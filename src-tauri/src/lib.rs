use rodio::{Decoder, OutputStream, Sink, Source};
use serde::Serialize;
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Sender};
use std::time::Duration;
use tauri::State;

static AUDIO_DATA: &[u8] = include_bytes!("song.mp3");
const MAX_AUDIO_BYTES: u64 = 100 * 1024 * 1024;
const SUPPORTED_EXTENSIONS: [&str; 4] = ["mp3", "wav", "flac", "ogg"];

type AudioReply = Sender<Result<PlaybackStatus, String>>;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Track {
    title: String,
    artist: String,
    kind: String,
    path: Option<String>,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum PlaybackPhase {
    Idle,
    Playing,
    Paused,
    Ended,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PlaybackStatus {
    track: Option<Track>,
    phase: PlaybackPhase,
    position: f64,
    duration: f64,
    volume: f32,
}

struct CurrentTrack {
    track: Track,
    duration: f64,
}

struct AudioOutput {
    _stream: OutputStream,
    sink: Sink,
}

impl AudioOutput {
    fn connect(volume: f32) -> Result<Self, String> {
        let (stream, handle) = OutputStream::try_default()
            .map_err(|error| format!("找不到可用的音频输出设备：{error}"))?;
        let sink =
            Sink::try_new(&handle).map_err(|error| format!("无法初始化音频播放器：{error}"))?;
        sink.set_volume(volume);
        Ok(Self {
            _stream: stream,
            sink,
        })
    }
}

enum AudioCommand {
    Play {
        data: Vec<u8>,
        track: Track,
        reply: AudioReply,
    },
    Toggle {
        reply: AudioReply,
    },
    Stop {
        reply: AudioReply,
    },
    Seek {
        seconds: f64,
        reply: AudioReply,
    },
    SetVolume {
        volume: f32,
        reply: AudioReply,
    },
    GetStatus {
        reply: AudioReply,
    },
}

struct AudioState {
    sender: Sender<AudioCommand>,
}

impl AudioState {
    fn request(
        &self,
        build: impl FnOnce(AudioReply) -> AudioCommand,
    ) -> Result<PlaybackStatus, String> {
        let (reply, response) = mpsc::channel();
        self.sender
            .send(build(reply))
            .map_err(|_| "音频服务已停止，请重启应用".to_string())?;
        response
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| "音频服务响应超时，请稍后重试".to_string())?
    }

    fn play(&self, data: Vec<u8>, track: Track) -> Result<PlaybackStatus, String> {
        self.request(|reply| AudioCommand::Play { data, track, reply })
    }

    fn status(&self) -> Result<PlaybackStatus, String> {
        self.request(|reply| AudioCommand::GetStatus { reply })
    }
}

fn snapshot(
    output: Option<&AudioOutput>,
    current: Option<&CurrentTrack>,
    volume: f32,
) -> PlaybackStatus {
    let Some(current) = current else {
        return PlaybackStatus {
            track: None,
            phase: PlaybackPhase::Idle,
            position: 0.0,
            duration: 0.0,
            volume,
        };
    };

    let Some(output) = output else {
        return PlaybackStatus {
            track: Some(current.track.clone()),
            phase: PlaybackPhase::Paused,
            position: 0.0,
            duration: current.duration,
            volume,
        };
    };

    let ended = output.sink.empty();
    let phase = if ended {
        PlaybackPhase::Ended
    } else if output.sink.is_paused() {
        PlaybackPhase::Paused
    } else {
        PlaybackPhase::Playing
    };
    let position = if ended {
        current.duration
    } else {
        let position = output.sink.get_pos().as_secs_f64();
        if current.duration > 0.0 {
            position.min(current.duration)
        } else {
            position
        }
    };

    PlaybackStatus {
        track: Some(current.track.clone()),
        phase,
        position,
        duration: current.duration,
        volume,
    }
}

fn audio_loop(receiver: mpsc::Receiver<AudioCommand>) {
    let mut output: Option<AudioOutput> = None;
    let mut current: Option<CurrentTrack> = None;
    let mut volume = 0.72_f32;

    for command in receiver {
        match command {
            AudioCommand::Play { data, track, reply } => {
                let result = (|| {
                    let decoder = Decoder::new(Cursor::new(data)).map_err(|error| {
                        format!("无法解码该音频，请确认文件完整且格式受支持：{error}")
                    })?;
                    let duration = decoder
                        .total_duration()
                        .map(|value| value.as_secs_f64())
                        .unwrap_or(0.0);

                    if output.is_none() {
                        output = Some(AudioOutput::connect(volume)?);
                    }
                    let audio = output.as_ref().ok_or("音频设备初始化失败")?;
                    audio.sink.clear();
                    audio.sink.set_volume(volume);
                    audio.sink.append(decoder);
                    audio.sink.play();
                    current = Some(CurrentTrack { track, duration });
                    Ok(snapshot(output.as_ref(), current.as_ref(), volume))
                })();
                let _ = reply.send(result);
            }
            AudioCommand::Toggle { reply } => {
                let result = (|| {
                    if current.is_none() {
                        return Err("请先选择一首音频".to_string());
                    }
                    let audio = output.as_ref().ok_or("音频设备尚未初始化")?;
                    if audio.sink.empty() {
                        return Err("已播放完毕，请点击重新播放".to_string());
                    }
                    if audio.sink.is_paused() {
                        audio.sink.play();
                    } else {
                        audio.sink.pause();
                    }
                    Ok(snapshot(output.as_ref(), current.as_ref(), volume))
                })();
                let _ = reply.send(result);
            }
            AudioCommand::Stop { reply } => {
                if let Some(audio) = output.as_ref() {
                    audio.sink.clear();
                }
                current = None;
                let _ = reply.send(Ok(snapshot(output.as_ref(), current.as_ref(), volume)));
            }
            AudioCommand::Seek { seconds, reply } => {
                let result = (|| {
                    let track = current.as_ref().ok_or("请先选择一首音频")?;
                    if track.duration <= 0.0 {
                        return Err("该音频未提供时长，无法拖动进度".to_string());
                    }
                    let audio = output.as_ref().ok_or("音频设备尚未初始化")?;
                    if audio.sink.empty() {
                        return Err("已播放完毕，请重新播放后再调整进度".to_string());
                    }
                    let target = seconds.clamp(0.0, track.duration);
                    audio
                        .sink
                        .try_seek(Duration::from_secs_f64(target))
                        .map_err(|error| format!("该音频不支持跳转：{error}"))?;
                    Ok(snapshot(output.as_ref(), current.as_ref(), volume))
                })();
                let _ = reply.send(result);
            }
            AudioCommand::SetVolume {
                volume: next_volume,
                reply,
            } => {
                volume = next_volume.clamp(0.0, 1.0);
                if let Some(audio) = output.as_ref() {
                    audio.sink.set_volume(volume);
                }
                let _ = reply.send(Ok(snapshot(output.as_ref(), current.as_ref(), volume)));
            }
            AudioCommand::GetStatus { reply } => {
                let _ = reply.send(Ok(snapshot(output.as_ref(), current.as_ref(), volume)));
            }
        }
    }
}

#[tauri::command]
fn play_builtin(state: State<'_, AudioState>) -> Result<PlaybackStatus, String> {
    let track = Track {
        title: "请不要带我走".to_string(),
        artist: "内置音频".to_string(),
        kind: "builtin".to_string(),
        path: None,
    };
    state.play(AUDIO_DATA.to_vec(), track)
}

#[tauri::command]
fn play_file(path: String, state: State<'_, AudioState>) -> Result<PlaybackStatus, String> {
    let (data, track) = read_local_audio(&path)?;
    state.play(data, track)
}

#[tauri::command]
fn toggle_pause(state: State<'_, AudioState>) -> Result<PlaybackStatus, String> {
    state.request(|reply| AudioCommand::Toggle { reply })
}

#[tauri::command]
fn stop_playback(state: State<'_, AudioState>) -> Result<PlaybackStatus, String> {
    state.request(|reply| AudioCommand::Stop { reply })
}

#[tauri::command]
fn seek_playback(seconds: f64, state: State<'_, AudioState>) -> Result<PlaybackStatus, String> {
    if !seconds.is_finite() || seconds < 0.0 {
        return Err("无效的播放位置".to_string());
    }
    state.request(|reply| AudioCommand::Seek { seconds, reply })
}

#[tauri::command]
fn set_volume(volume: f32, state: State<'_, AudioState>) -> Result<PlaybackStatus, String> {
    if !volume.is_finite() {
        return Err("无效的音量".to_string());
    }
    state.request(|reply| AudioCommand::SetVolume { volume, reply })
}

#[tauri::command]
fn get_playback_status(state: State<'_, AudioState>) -> Result<PlaybackStatus, String> {
    state.status()
}

fn read_local_audio(raw_path: &str) -> Result<(Vec<u8>, Track), String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err("未选择音频文件".to_string());
    }
    let path = PathBuf::from(trimmed);
    if !is_supported_audio(&path) {
        return Err("仅支持 MP3、WAV、FLAC 和 OGG 音频".to_string());
    }
    let metadata = fs::metadata(&path).map_err(|error| format!("无法读取所选文件：{error}"))?;
    if !metadata.is_file() {
        return Err("所选路径不是音频文件".to_string());
    }
    if metadata.len() == 0 {
        return Err("所选音频是空文件".to_string());
    }
    if metadata.len() > MAX_AUDIO_BYTES {
        return Err("音频不能超过 100 MB，请选择较小的文件".to_string());
    }

    let data = fs::read(&path).map_err(|error| format!("读取音频失败：{error}"))?;
    let title = path
        .file_stem()
        .map(|name| name.to_string_lossy().into_owned())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "未命名音频".to_string());
    let track = Track {
        title,
        artist: "本地音频".to_string(),
        kind: "local".to_string(),
        path: Some(path.to_string_lossy().into_owned()),
    };
    Ok((data, track))
}

fn is_supported_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| {
            SUPPORTED_EXTENSIONS
                .iter()
                .any(|supported| extension.eq_ignore_ascii_case(supported))
        })
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::is_supported_audio;
    use std::path::Path;

    #[test]
    fn accepts_supported_audio_case_insensitively() {
        assert!(is_supported_audio(Path::new("song.MP3")));
        assert!(is_supported_audio(Path::new("录音.wav")));
        assert!(is_supported_audio(Path::new("album.flac")));
        assert!(is_supported_audio(Path::new("voice.ogg")));
    }

    #[test]
    fn rejects_unknown_or_missing_extensions() {
        assert!(!is_supported_audio(Path::new("song.aac")));
        assert!(!is_supported_audio(Path::new("song")));
    }

    #[test]
    fn bundled_audio_can_be_decoded() {
        let decoded = rodio::Decoder::new(std::io::Cursor::new(super::AUDIO_DATA));
        assert!(decoded.is_ok());
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let (sender, receiver) = mpsc::channel::<AudioCommand>();
    std::thread::Builder::new()
        .name("audio-engine".to_string())
        .spawn(move || audio_loop(receiver))
        .expect("无法创建音频线程");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AudioState { sender })
        .invoke_handler(tauri::generate_handler![
            play_builtin,
            play_file,
            toggle_pause,
            stop_playback,
            seek_playback,
            set_volume,
            get_playback_status
        ])
        .run(tauri::generate_context!())
        .expect("Tauri 启动失败");
}
