# 自嘲熊 FM

一个基于 **Tauri 2 + React 19 + TypeScript + Rust + Rodio** 的个人桌面音频播放器。默认是置顶桌宠，点击后展开完整播放器，收起时继续播放。

## 已实现

- 项目原有 `song.mp3` 作为播放列表固定第一首
- 内置自制示例音频 `demo.wav`（6 秒和弦音，可用于验证 WAV 解码与自动续播）
- 批量添加本地 MP3 / WAV / FLAC / OGG，单文件最大 100 MB
- 播放/暂停/停止、上一首/下一首、播放结束后自动续播
- 播放列表保存在本机，支持移除本地歌曲
- 真实播放状态、进度显示、拖动跳转和音量控制
- 音频设备、解码、文件读取等错误的界面反馈
- 桌宠与播放器双形态；桌宠背景完全透明，整体不使用窗口、图片或控件阴影
- 自绘标题栏（收回桌宠、最小化、关闭），展开后进入任务栏，收起后恢复置顶
- 自嘲熊界面形象、动画和全套应用图标
- 网易云音乐官方网页接力，以及后续官方 SDK 的 Provider 适配位置

音频由 Rust 音频线程统一处理，前端每 500 ms 获取真实状态，不再根据按钮点击猜测播放状态。本地文件只在本地读取和解码，不会上传。

## 在 IntelliJ 中运行

1. 使用 IntelliJ 打开项目根目录：`D:\ST\code\tauri-app`。
2. 确认项目使用 Node.js 22+，本机已安装 Rust 工具链。
3. 首次运行在终端执行 `npm install`。
4. 在右上角 **Run/Debug Configurations** 中选择：
   - **自嘲熊 FM - Tauri Dev**：启动完整桌面应用，推荐。
   - **自嘲熊 FM - Frontend**：仅启动 Vite 页面，用于检查界面；浏览器中没有 Tauri 音频和窗口能力。
   - **自嘲熊 FM - Production Build**：构建前端和桌面包。

运行配置保存在 `.idea/runConfigurations/`，无需迁移 IDE。

### 命令行等价操作

```bash
npm install
npm run tauri dev
```

构建发布包：

```bash
npm run tauri build
```

安装包输出到 `src-tauri/target/release/bundle/`。

### 验证

```bash
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

## 项目结构

```text
src/
  App.tsx                 桌宠、播放器、播放列表与交互
  App.css                 统一浅色视觉、响应式布局与动画
  musicProvider.ts        网易云音乐官方接力与 SDK 替换接口
  assets/                 自嘲熊素材与图标源文件
src-tauri/
  src/lib.rs              音频线程、命令、状态与文件校验
  src/song.mp3            原项目内置音频
  src/demo.wav            自制 WAV 示例音频（6 秒，用于格式验证）
  capabilities/           窗口、文件对话框和外链权限
  tauri.conf.json         应用名称、窗口、CSP 与打包配置
.idea/runConfigurations/  IntelliJ 启动配置
```

## 网易云音乐与手机端接入结论

网易云音乐有[官方开放平台](https://developer.music.163.com/st/developer)，并提供第三方移动应用与云音乐移动端交互能力。该能力不是匿名开放 API：正式接入需要申请应用，使用官方分配的 `appId`、包名/签名、RSA 签名、设备信息以及按接口要求的用户 `accessToken`。

因此，当前桌面项目**不能直接读取手机网易云账号、歌单或控制手机播放**。仅在前端填写一个非官方 API 地址无法解决授权、版权和稳定性问题，本项目没有采用这类方案。

当前实现：

- `src/musicProvider.ts` 封装官方网页接力。
- 界面明确展示“未连接账号，不控制手机播放”。
- Provider 预留 `official-mobile-sdk` 模式，审核通过后可替换实现。

后续正式手机互联建议：

1. 在官方平台申请移动应用接入并取得凭证。
2. 开发 Android 伴生模块，通过官方移动 SDK 与网易云音乐交互。
3. 桌面端与伴生模块采用配对后的局域网通道通信；密钥和令牌不放入 React，也不硬编码到仓库。
4. 在官方能力范围内实现播放状态、切歌和收藏；不可用的能力继续保留官网接力。

## 素材与分发提示

- 自嘲熊（自分ツッコミくま / Joke Bear）角色权利属于原作者 Nagano 及相关权利方。
- 当前素材取自 [Joke Bear Collection](https://www.line-stickers.com/joke-bear-collection/)，按用户要求仅用于个人本地项目。
- 公开分发、商用或制作周边前，需要另行取得相应授权。
- `src-tauri/src/song.mp3` 沿用原项目，公开分发前同样应确认音频授权。
- `src-tauri/src/demo.wav` 为本实验自制合成音频，可自由使用。
