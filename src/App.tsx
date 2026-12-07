import { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/plugin-dialog';
import bearUrl from './assets/joke-bear.png';
import { neteaseProvider } from './musicProvider';
import './App.css';

type PlaybackPhase = 'idle' | 'playing' | 'paused' | 'ended';

type Track = {
    title: string;
    artist: string;
    kind: 'builtin' | 'local';
    path: string | null;
};

type PlaybackStatus = {
    track: Track | null;
    phase: PlaybackPhase;
    position: number;
    duration: number;
    volume: number;
};

type IconName =
    | 'play'
    | 'pause'
    | 'stop'
    | 'previous'
    | 'next'
    | 'folder'
    | 'plus'
    | 'trash'
    | 'volume'
    | 'external'
    | 'minimize'
    | 'minus'
    | 'close'
    | 'music'
    | 'list';

type ViewTab = 'playlist' | 'netease';

const PLAYLIST_STORAGE_KEY = 'zichaoxiong-fm-playlist-v1';

const BUILTIN_TRACK: Track = {
    title: '请不要带我走',
    artist: '内置音频',
    kind: 'builtin',
    path: null,
};

const INITIAL_STATUS: PlaybackStatus = {
    track: null,
    phase: 'idle',
    position: 0,
    duration: 0,
    volume: 0.72,
};

const PHASE_LABEL: Record<PlaybackPhase, string> = {
    idle: '等待营业',
    playing: '正在播放',
    paused: '已暂停',
    ended: '播放完毕',
};

const BEAR_COPY: Record<PlaybackPhase, string> = {
    idle: '今天也勉强营业。',
    playing: '别问我，我也在硬撑。',
    paused: '暂停一下，很合理。',
    ended: '放完了，我也不容易。',
};

function errorText(error: unknown) {
    return typeof error === 'string' ? error : error instanceof Error ? error.message : String(error);
}

function formatTime(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function trackId(track: Track) {
    return track.kind === 'builtin' ? 'builtin' : `local:${(track.path ?? track.title).toLowerCase()}`;
}

function localTrackFromPath(path: string): Track {
    const filename = path.split(/[\\/]/).pop() ?? path;
    const title = filename.replace(/\.[^.]+$/, '') || filename;
    return {
        title,
        artist: '本地音频',
        kind: 'local',
        path,
    };
}

function loadPlaylist(): Track[] {
    try {
        const stored = JSON.parse(localStorage.getItem(PLAYLIST_STORAGE_KEY) ?? '[]');
        if (!Array.isArray(stored)) return [BUILTIN_TRACK];
        const seen = new Set<string>();
        const localTracks = stored.flatMap((item): Track[] => {
            if (!item || item.kind !== 'local' || typeof item.path !== 'string' || !item.path.trim()) return [];
            const track = localTrackFromPath(item.path);
            if (seen.has(trackId(track))) return [];
            seen.add(trackId(track));
            return [track];
        });
        return [BUILTIN_TRACK, ...localTracks];
    } catch {
        return [BUILTIN_TRACK];
    }
}

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
    return (
        <svg
            aria-hidden="true"
            className="icon"
            fill="none"
            height={size}
            viewBox="0 0 24 24"
            width={size}
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
        >
            {name === 'play' && <path d="m8 5 11 7-11 7Z" fill="currentColor" stroke="none" />}
            {name === 'pause' && <path d="M7 5h3v14H7zm7 0h3v14h-3z" fill="currentColor" stroke="none" />}
            {name === 'stop' && <rect height="12" rx="2" width="12" x="6" y="6" />}
            {name === 'previous' && <><path d="M6 5v14" /><path d="m18 6-8 6 8 6Z" fill="currentColor" stroke="none" /></>}
            {name === 'next' && <><path d="M18 5v14" /><path d="m6 6 8 6-8 6Z" fill="currentColor" stroke="none" /></>}
            {name === 'folder' && <path d="M3 7.5V6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />}
            {name === 'plus' && <path d="M12 5v14M5 12h14" />}
            {name === 'trash' && <><path d="M4 7h16M9 7V5h6v2m-8 0 1 13h8l1-13" /><path d="M10 11v5m4-5v5" /></>}
            {name === 'list' && <><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="3" /></>}
            {name === 'volume' && <><path d="M5 10v4h3l4 4V6L8 10Z" /><path d="M15 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10" /></>}
            {name === 'external' && <><path d="M14 5h5v5m0-5-8 8" /><path d="M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>}
            {name === 'minimize' && <><path d="M8 3v5H3m13-5v5h5M8 21v-5H3m13 5v-5h5" /></>}
            {name === 'minus' && <path d="M5 12h14" />}
            {name === 'close' && <path d="m6 6 12 12M18 6 6 18" />}
            {name === 'music' && <><path d="M9 18V6l10-2v12" /><circle cx="6" cy="18" r="3" /><circle cx="16" cy="16" r="3" /></>}
        </svg>
    );
}

function App() {
    const [inPlayer, setInPlayer] = useState(false);
    const [status, setStatus] = useState<PlaybackStatus>(INITIAL_STATUS);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [seekValue, setSeekValue] = useState<number | null>(null);
    const [volumeValue, setVolumeValue] = useState<number | null>(null);
    const [showProviderDetails, setShowProviderDetails] = useState(false);
    const [activeTab, setActiveTab] = useState<ViewTab>('playlist');
    const [playlist, setPlaylist] = useState<Track[]>(loadPlaylist);
    const appWindow = useMemo(() => getCurrentWindow(), []);

    useEffect(() => {
        let active = true;
        const refresh = async () => {
            try {
                const next = await invoke<PlaybackStatus>('get_playback_status');
                if (active) setStatus(next);
            } catch {
                // Commands triggered by the user surface errors inline; background polling stays quiet.
            }
        };
        void refresh();
        const timer = window.setInterval(refresh, 500);
        return () => {
            active = false;
            window.clearInterval(timer);
        };
    }, []);

    useEffect(() => {
        try {
            const localTracks = playlist.filter((item) => item.kind === 'local');
            localStorage.setItem(PLAYLIST_STORAGE_KEY, JSON.stringify(localTracks));
        } catch {
            // Playback still works when storage is unavailable.
        }
    }, [playlist]);

    const execute = useCallback(async (command: string, args?: Record<string, unknown>) => {
        setBusy(true);
        setError('');
        try {
            const next = await invoke<PlaybackStatus>(command, args);
            setStatus(next);
            return next;
        } catch (commandError) {
            setError(errorText(commandError));
            return null;
        } finally {
            setBusy(false);
        }
    }, []);

    const enterPlayer = async () => {
        setError('');
        try {
            await appWindow.setSize(new LogicalSize(900, 700));
            await appWindow.setShadow(false);
            await appWindow.setAlwaysOnTop(false);
            await appWindow.setSkipTaskbar(false);
            await appWindow.center();
            setInPlayer(true);
        } catch (windowError) {
            setError(`展开播放器失败：${errorText(windowError)}`);
        }
    };

    const exitPlayer = async () => {
        setError('');
        try {
            await appWindow.setSize(new LogicalSize(168, 172));
            await appWindow.setShadow(false);
            await appWindow.setAlwaysOnTop(true);
            await appWindow.setSkipTaskbar(true);
            setInPlayer(false);
        } catch (windowError) {
            setError(`收起桌宠失败：${errorText(windowError)}`);
        }
    };

    const minimizeWindow = async () => {
        try {
            await appWindow.minimize();
        } catch (windowError) {
            setError(`最小化失败：${errorText(windowError)}`);
        }
    };

    const closeWindow = async () => {
        try {
            await appWindow.close();
        } catch (windowError) {
            setError(`关闭失败：${errorText(windowError)}`);
        }
    };

    const playPlaylistItem = useCallback(async (item: Track) => {
        if (item.kind === 'builtin') {
            await execute('play_builtin');
        } else if (item.path) {
            await execute('play_file', { path: item.path });
        }
    }, [execute]);

    const handlePrimaryAction = async () => {
        if (status.phase === 'playing' || status.phase === 'paused') {
            await execute('toggle_pause');
            return;
        }
        if (status.phase === 'ended' && status.track) {
            const currentItem = playlist.find((item) => trackId(item) === trackId(status.track as Track));
            await playPlaylistItem(currentItem ?? playlist[0] ?? BUILTIN_TRACK);
            return;
        }
        await playPlaylistItem(playlist[0] ?? BUILTIN_TRACK);
    };

    const importLocalAudio = async () => {
        setError('');
        try {
            const selected = await open({
                multiple: true,
                directory: false,
                title: '选择要加入播放列表的音频',
                filters: [{ name: '音频文件', extensions: ['mp3', 'wav', 'flac', 'ogg'] }],
            });
            const paths = Array.isArray(selected) ? selected : selected ? [selected] : [];
            if (paths.length === 0) return;

            const additions = paths.map(localTrackFromPath);
            setPlaylist((previous) => {
                const known = new Set(previous.map(trackId));
                const unique = additions.filter((item) => {
                    const id = trackId(item);
                    if (known.has(id)) return false;
                    known.add(id);
                    return true;
                });
                return [...previous, ...unique];
            });
            setActiveTab('playlist');
            await execute('play_file', { path: paths[0] });
        } catch (dialogError) {
            setError(`选择文件失败：${errorText(dialogError)}`);
        }
    };

    const skipTrack = (direction: -1 | 1) => {
        if (playlist.length === 0) return;
        const activeIndex = status.track
            ? playlist.findIndex((item) => trackId(item) === trackId(status.track as Track))
            : -1;
        const nextIndex = activeIndex < 0
            ? (direction === 1 ? 0 : playlist.length - 1)
            : (activeIndex + direction + playlist.length) % playlist.length;
        void playPlaylistItem(playlist[nextIndex]);
    };

    const removePlaylistItem = async (item: Track) => {
        if (item.kind !== 'local') return;
        const isActive = status.track ? trackId(status.track) === trackId(item) : false;
        setPlaylist((previous) => previous.filter((entry) => trackId(entry) !== trackId(item)));
        if (isActive) await execute('stop_playback');
    };

    useEffect(() => {
        if (status.phase !== 'ended' || !status.track || playlist.length <= 1) return;
        const endedId = trackId(status.track);
        const endedIndex = playlist.findIndex((item) => trackId(item) === endedId);
        if (endedIndex < 0) return;
        const nextItem = playlist[(endedIndex + 1) % playlist.length];
        const timer = window.setTimeout(() => void playPlaylistItem(nextItem), 550);
        return () => window.clearTimeout(timer);
    }, [status.phase, status.track?.kind, status.track?.path, playlist, playPlaylistItem]);

    const commitSeek = async (value: number) => {
        await execute('seek_playback', { seconds: value });
        setSeekValue(null);
    };

    const commitVolume = async (percent: number) => {
        await execute('set_volume', { volume: percent / 100 });
        setVolumeValue(null);
    };

    const openNetEase = async () => {
        setError('');
        try {
            await neteaseProvider.open();
        } catch (openError) {
            setError(`无法打开网易云音乐：${errorText(openError)}`);
        }
    };

    if (!inPlayer) {
        return (
            <main className="pet-view">
                {error && <div className="pet-error" role="alert">{error}</div>}
                <div className="pet-drag-area" data-tauri-drag-region>
                    <button className="pet-button" onClick={enterPlayer} title="打开自嘲熊 FM">
                        <span className={`pet-presence ${status.phase}`} />
                        <img alt="戴耳机的自嘲熊" className={`pet-bear ${status.phase}`} src={bearUrl} />
                        <span className="pet-caption">勉强营业</span>
                    </button>
                </div>
            </main>
        );
    }

    const track = status.track;
    const activeTrackId = track ? trackId(track) : null;
    const displayedPosition = seekValue ?? status.position;
    const displayedVolume = volumeValue ?? Math.round(status.volume * 100);

    return (
        <main className="player-view">
            <header className="app-header" data-tauri-drag-region>
                <div className="brand" data-tauri-drag-region>
                    <span className="brand-icon"><Icon name="music" size={19} /></span>
                    <div>
                        <strong>自嘲熊 FM</strong>
                        <span>放一首，撑一会儿。</span>
                    </div>
                </div>
                <div className="header-actions">
                    <button className="quiet-button collapse-button" onClick={exitPlayer}>
                        <Icon name="minimize" size={17} />
                        收回桌宠
                    </button>
                    <button aria-label="最小化" className="window-action" onClick={() => void minimizeWindow()} title="最小化">
                        <Icon name="minus" size={15} />
                    </button>
                    <button aria-label="关闭" className="window-action close-window" onClick={() => void closeWindow()} title="关闭">
                        <Icon name="close" size={15} />
                    </button>
                </div>
            </header>

            <div className="player-workspace">
                <section className="mascot-panel" aria-label="自嘲熊状态">
                    <div className={`mascot-stage ${status.phase}`}>
                        <span className="stage-note note-one">♪</span>
                        <span className="stage-note note-two">♫</span>
                        <div className="record-ring" />
                        <img alt="戴耳机的自嘲熊" className="mascot-image" src={bearUrl} />
                    </div>
                    <div className="speech-bubble">{BEAR_COPY[status.phase]}</div>
                    <span className="mascot-footnote">不保证治愈，但保证陪伴。</span>
                </section>

                <section className="playback-panel" aria-label="播放控制">
                    <div className="track-heading">
                        <div className={`playback-state ${status.phase}`}>
                            <span />{PHASE_LABEL[status.phase]}
                        </div>
                        <h1>{track?.title ?? '还没有播放'}</h1>
                        <p>{track?.artist ?? '选一首，给今天垫个底。'}</p>
                    </div>

                    <div className="timeline">
                        <input
                            aria-label="播放进度"
                            disabled={status.duration <= 0 || status.phase === 'idle' || status.phase === 'ended'}
                            max={status.duration || 0}
                            min="0"
                            onChange={(event) => setSeekValue(Number(event.target.value))}
                            onPointerUp={(event) => void commitSeek(Number(event.currentTarget.value))}
                            onKeyUp={(event) => void commitSeek(Number(event.currentTarget.value))}
                            step="0.1"
                            type="range"
                            value={displayedPosition}
                        />
                        <div className="time-row">
                            <span>{formatTime(displayedPosition)}</span>
                            <span>{status.duration > 0 ? formatTime(status.duration) : '--:--'}</span>
                        </div>
                    </div>

                    <div className="transport-row">
                        <button
                            aria-label="停止播放"
                            className="icon-button stop-button"
                            disabled={status.phase === 'idle' || busy}
                            onClick={() => void execute('stop_playback')}
                            title="停止"
                        >
                            <Icon name="stop" size={18} />
                        </button>
                        <button
                            aria-label="上一首"
                            className="icon-button"
                            disabled={busy || playlist.length === 0}
                            onClick={() => skipTrack(-1)}
                            title="上一首"
                        >
                            <Icon name="previous" size={19} />
                        </button>
                        <button
                            aria-label={status.phase === 'playing' ? '暂停' : status.phase === 'paused' ? '继续' : '播放'}
                            className={`primary-play ${busy ? 'is-busy' : ''}`}
                            disabled={busy}
                            onClick={() => void handlePrimaryAction()}
                        >
                            <Icon name={status.phase === 'playing' ? 'pause' : 'play'} size={28} />
                        </button>
                        <button
                            aria-label="下一首"
                            className="icon-button"
                            disabled={busy || playlist.length === 0}
                            onClick={() => skipTrack(1)}
                            title="下一首"
                        >
                            <Icon name="next" size={19} />
                        </button>
                    </div>

                    <div className="volume-row">
                        <Icon name="volume" size={19} />
                        <input
                            aria-label="音量"
                            max="100"
                            min="0"
                            onChange={(event) => setVolumeValue(Number(event.target.value))}
                            onPointerUp={(event) => void commitVolume(Number(event.currentTarget.value))}
                            onKeyUp={(event) => void commitVolume(Number(event.currentTarget.value))}
                            step="1"
                            type="range"
                            value={displayedVolume}
                        />
                        <span>{displayedVolume}%</span>
                    </div>

                    {error && <div className="error-banner" role="alert">{error}</div>}

                    <div className="source-actions">
                        <button className="secondary-button" disabled={busy} onClick={() => void importLocalAudio()}>
                            <Icon name="plus" size={17} />添加本地音频
                        </button>
                        <span>可多选 · MP3 / WAV / FLAC / OGG</span>
                    </div>

                    <div className="resource-tabs" role="tablist" aria-label="播放列表与音乐服务">
                        <button
                            aria-selected={activeTab === 'playlist'}
                            className={`resource-tab ${activeTab === 'playlist' ? 'active' : ''}`}
                            onClick={() => setActiveTab('playlist')}
                            role="tab"
                        >
                            <Icon name="list" size={15} />播放列表
                            <span className="tab-count">{playlist.length}</span>
                        </button>
                        <button
                            aria-selected={activeTab === 'netease'}
                            className={`resource-tab ${activeTab === 'netease' ? 'active' : ''}`}
                            onClick={() => setActiveTab('netease')}
                            role="tab"
                        >
                            <span className="tiny-netease-mark">网</span>网易云接力
                        </button>
                    </div>

                    {activeTab === 'playlist' ? (
                        <article className="playlist-card">
                            <div className="playlist-heading">
                                <span>本机播放列表 · 自动保存</span>
                                <button className="text-button" disabled={busy} onClick={() => void importLocalAudio()}>
                                    添加歌曲
                                </button>
                            </div>
                            <ul className="playlist">
                                {playlist.map((item, index) => {
                                    const isActive = activeTrackId === trackId(item);
                                    return (
                                        <li className={isActive ? 'active' : ''} key={trackId(item)}>
                                            <button
                                                className="track-row"
                                                disabled={busy}
                                                onClick={() => void playPlaylistItem(item)}
                                            >
                                                <span className="track-number">
                                                    {isActive && status.phase === 'playing' ? (
                                                        <span className="now-bars" aria-hidden="true"><i /><i /><i /></span>
                                                    ) : String(index + 1).padStart(2, '0')}
                                                </span>
                                                <span className="track-copy">
                                                    <strong>{item.title}</strong>
                                                    <small>{item.kind === 'builtin' ? '内置音频' : '本地音频'}</small>
                                                </span>
                                            </button>
                                            {item.kind === 'local' && (
                                                <button
                                                    aria-label={`从播放列表移除 ${item.title}`}
                                                    className="remove-track"
                                                    onClick={() => void removePlaylistItem(item)}
                                                    title="从列表移除"
                                                >
                                                    <Icon name="trash" size={14} />
                                                </button>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </article>
                    ) : (
                        <article className="provider-card">
                            <div className="provider-heading">
                                <div className="netease-mark">网</div>
                                <div>
                                    <strong>网易云音乐 · 官方接力</strong>
                                    <span>未连接账号，不控制手机播放</span>
                                </div>
                            </div>
                            <div className="provider-actions">
                                <button className="provider-open" onClick={() => void openNetEase()}>
                                    打开官网<Icon name="external" size={15} />
                                </button>
                                <button className="text-button" onClick={() => setShowProviderDetails((visible) => !visible)}>
                                    {showProviderDetails ? '收起说明' : '接入说明'}
                                </button>
                            </div>
                            {showProviderDetails && (
                                <p className="provider-details">
                                    官方移动应用 SDK 需要 appId、包名/签名、RSA 签名及用户 accessToken。
                                    当前未申请凭证，因此仅提供官网接力；后续可在官方审核通过后替换为移动端 SDK 桥接，不使用逆向 API。
                                </p>
                            )}
                        </article>
                    )}
                </section>
            </div>

            <footer className="app-footer">
                <span>音频仅在本地解码，不会上传。</span>
                <span>个人桌面版 · v0.2.0</span>
            </footer>
        </main>
    );
}

export default App;
