<p align="center">
  <img src="design/feather-air/line/Feather.png" width="96" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center">酷狗音乐与网易云音乐的桌面播放器 · 逐字歌词 · K 歌 · 智能歌单</p>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 及以上 Apple Silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
</p>

Feather 是一款面向 macOS 和 Windows 的开源音乐播放器。点击播放栏的封面，让黑胶随歌声转动，或跟着逐字点亮的歌词唱一首歌。

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="「我怀念的」黑胶舞台与示例专辑 Afterlight">
</p>

## 下载

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg"><img src="https://img.shields.io/badge/下载-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="下载 macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe"><img src="https://img.shields.io/badge/下载-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="下载 Windows EXE"></a>
</p>

| 平台 | 安装包 | 安装方法 |
| --- | --- | --- |
| macOS 12 及以上 · Apple Silicon | [DMG 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 打开镜像，将 Feather 拖入「应用程序」。应用采用临时签名，未经 Apple 公证。 |
| Windows x64 | [EXE 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 双击安装包，按向导完成安装。安装包未经数字签名，Windows 可能会提示发布者未知。 |

[1.2.4 发行说明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.4) · [全部版本](https://github.com/Pankiller1/Feather/releases)

## 界面

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="「独家记忆」封面长廊与同步歌词">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="「音你而在」霓虹灯下的双行跟唱歌词">
</p>

<p align="center"><sub>左：「独家记忆」封面长廊　·　右：「音你而在」K 歌</sub></p>

## 主要功能

### 两个平台，一个播放器

- 在侧边栏顶部切换酷狗音乐和网易云音乐，两个账号可以同时登录，重启后记住上次的选择。
- 网易云支持扫码登录、推荐与电台、听歌排行、歌单管理，以及标准、极高、无损和 Hi-Res 音质。
- 登录酷狗后，Feather 默认每天尝试领取畅听 VIP 并升级特权。实际权益以酷狗返回结果为准，可在偏好设置中搜索「自动领取酷狗 VIP」关闭。

### 沉浸舞台与 K 歌

- 八种舞台可自由排序：字字句句、为你写诗、我怀念的、独家记忆、词不达意、浪漫血液、音你而在、雨一直下。
- 歌词逐字点亮，支持译文和罗马音；歌词外观、字号和时间偏移都可以调整。
- 在「音你而在」开启 K 歌，可以分别调节人声和伴奏，按住 `V` 临时听原唱。

### 桌面播放

- iPod 迷你播放器：沿转盘拖动调节音量，双击屏幕在封面与频谱间切换。
- 桌面悬浮歌词可固定在其他窗口上方，macOS 还支持菜单栏实时歌词。
- 关闭窗口后可在系统托盘继续播放；播放栏可选柔和磨砂或液态玻璃效果。

### 播放与音效

- 歌曲过渡提供智能节奏、柔和混音、无缝衔接和关闭四种模式，适合现场专辑和混播。
- 支持响度均衡、十段均衡器和 12 组预设。

### 智能歌单与 AI

- 按收听次数、收藏状态、夜间播放、去年同月等条件自动生成歌单，也可以自定义规则和排序。
- 可选的 AI 功能：一句话听歌、整理收藏、从文字导入歌单、舞台导演、昨日回响和音乐杂志。

### Replay 档案

- 按月、季度或年度回顾常听的歌手和歌曲，重听整期歌单或导出海报。
- 同一局域网的两台电脑可以用配对码同步 Replay 档案。

### 本地音乐与扩展

- 拖入音频文件直接播放，或扫描文件夹，按歌手和专辑浏览。
- 扩展商店使用 [MELUNE 目录](https://github.com/HaydenXue/melune-plugins)，安装前可以核对来源和权限。

## 三步上手

1. 安装并打开 Feather。
2. 在侧边栏顶部选择酷狗音乐或网易云音乐，扫码登录。
3. 播放一首歌，点击底部播放栏的封面进入沉浸舞台。

<details>
<summary>跟唱、AI 与在线服务</summary>

**跟唱**　在沉浸舞台选择「音你而在」，播放支持的歌曲后点「K 歌」。按住 `V` 临时听原唱，松开恢复之前的混音。

网易云歌曲只有逐行歌词时，这个舞台会用歌名和歌手在酷狗查找逐字歌词。开启 K 歌后，音源和歌词一起切换到酷狗，退出后从当前进度继续播放网易云原曲。无需登录酷狗。

**AI 歌单**　在「偏好设置 → 智能服务」配置 [OpenCode Go](https://opencode.ai/docs/console/go/) 或兼容 Chat Completions 的服务。试试在「一句话听歌」里输入「从收藏里挑 45 分钟适合夜间开车的歌」，预览后再调整。

AI 默认关闭，密钥在本机加密保存。测试和生成可能产生费用。根据所用功能，服务商会收到你的需求、候选曲目信息、粘贴的文字或听歌摘要。舞台导演只有在你单独开启后才发送歌词正文。

桌面端内置 [ncm-api-rs](https://github.com/linyisu/ncm-api-rs)，无需单独部署服务。Feather 是独立的第三方客户端，与酷狗和网易云音乐均无隶属关系。

扩展商店使用 [MELUNE 目录](https://github.com/HaydenXue/melune-plugins)。安装前请核对来源和权限。开发者可查阅[插件协议](docs/PLUGIN_SPEC.md)。

</details>

<details>
<summary>使用须知</summary>

- 安装包未经 Apple 公证或数字签名，首次运行时系统可能提示未知发布者。
- 网易云只播放当前账号有完整播放权限的曲目，遇到只能试听或无法播放的歌曲时不会自动换源。
- 歌曲下载请遵守相应服务的使用条款，仅保存已获授权的内容。

</details>

<details>
<summary>从源码构建</summary>

安装 Rust 稳定版、Node.js 22 或更高版本和 pnpm。macOS 需要 Xcode 命令行工具，Windows 需要 Visual Studio 的「使用 C++ 的桌面开发」工作负载和 WebView2 运行时。克隆时请一并拉取 `server` 子模块。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

退出开发模式后，在项目根目录运行对应平台的命令。macOS 镜像验证通过后，项目根目录只保留最新的 `Feather.dmg`。

| 平台 | 构建命令 | 产物 |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

### 运行测试

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## 来源与许可

Feather 基于 Hayden Xue 和贡献者开发的 [弥音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5，沿用 [GPL-3.0-only](LICENSE)。感谢原项目及[第三方依赖的维护者](THIRD_PARTY_NOTICES.md)。

歌曲下载请遵守相应服务的使用条款，仅保存已获授权的内容。另见[原项目的「严禁倒卖」声明](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.md)。

如果 Feather 对你有帮助，欢迎给仓库点一个 Star。
