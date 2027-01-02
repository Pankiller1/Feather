<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="88" alt="Feather (黑黄)">
  <img src="src-tauri/icons/white-red-256.png" width="88" alt="Feather (白红)">
</p>

<h1 align="center">Feather 羽·音</h1>

<p align="center"><strong>为听歌而生的沉浸式开源音乐播放器</strong><br>支持 9 种歌词与黑胶舞台、双轨原版 K 歌、桌宠小羽、iPod 迷你窗与回响卡片</p>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 及以上 Apple Silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
  <img src="https://img.shields.io/badge/Android-6%2B-26734D?style=flat-square&logo=android" alt="Android 6+">
</p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg"><img src="https://img.shields.io/badge/下载-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="下载 macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe"><img src="https://img.shields.io/badge/下载-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="下载 Windows EXE"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk"><img src="https://img.shields.io/badge/下载-Android%20APK-26734D?style=for-the-badge&logo=android" alt="下载 Android APK"></a>
</p>

<p align="center">
  <a href="#下载与安装">安装说明与校验</a> ·
  <a href="https://github.com/Pankiller1/Feather/releases/tag/feather-v1.3.2">1.3.2 发行说明</a> ·
  <a href="https://github.com/Pankiller1/Feather/releases">全部版本</a>
</p>

<p align="center">
  <img src="docs/screenshots/feather/poem.jpg" width="100%" alt="「为你写诗」沉浸歌词舞台">
</p>

Feather 是一款跨平台开源音乐播放器。桌面端（macOS / Windows）基于 Tauri、Vue 与 Rust 原生音频引擎，同时支持**酷狗音乐、网易云音乐与本地曲库**；Android 手机端支持酷狗音乐、连续 K 歌与局域网同步听歌记录到电脑。

## 核心亮点

- **9 种沉浸舞台** — 涵盖「为你写诗」、可搓碟与拨动唱针的黑胶舞台、雨夜手写歌词、对唱分栏「消散对白」与 3D 封面画廊；支持译文、罗马音、时间校准与 1080p 歌词海报导出。
- **双轨原版 K 歌** — 独立调节人声与伴奏音量，按住即可听原唱；网易云逐行歌曲可自动匹配酷狗逐字歌词与伴奏跟唱，Android 端支持连续 K 歌与选句循环练唱。
- **双平台独立并存** — 桌面端可同时登录酷狗与网易云，切换平台时独立保留各自队列与进度；本地曲库支持拖拽播放与文件夹扫描。
- **Rust 原生音频引擎** — 流式解码 FLAC / MP3 / OGG，内置响度均衡、输出增益、智能节奏/柔和/无缝过渡、10 段 EQ（12 组预设）、空间音效与 IR 卷积混响。
- **桌宠小羽 & iPod 迷你窗** — 小羽随音乐节奏轻摇踩拍、切歌时「飞羽报幕」；桌面与 Android 均内置可转盘操控的复古 iPod 播放器。
- **回响卡片（Echo Cards）** — 本地记录听歌数据，按月与年度生成可翻页的听歌日历与特刊海报，支持局域网合并电脑与手机的 Replay 档案。

## 舞台与界面一览

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/vinyl.jpg" alt="黑胶唱片舞台" width="100%"><br>
      <sub><b>黑胶舞台「我怀念的」</b>· 点击播停、外圈搓碟、拖动唱针定位</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/ktv.jpg" alt="双轨 K 歌舞台" width="100%"><br>
      <sub><b>双轨 K 歌「音你而在」</b>· 人声/伴奏独立混音，按住 <code>V</code> 听原唱</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/covers.jpg" alt="3D 封面画廊" width="100%"><br>
      <sub><b>封面画廊「独家记忆」</b>· 专辑陈列与专辑取色氛围光</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/echo-calendar.jpg" alt="回响卡片听歌日历" width="100%"><br>
      <sub><b>回响卡片</b>· 按日回顾听歌时长与年度代表曲目</sub>
    </td>
  </tr>
</table>

## 桌面端（macOS · Windows）

### 沉浸体验与桌面伴侣
- **多形态沉浸舞台**：9 种舞台支持自定义排序与快捷菜单。「消散对白」可手动分配对唱角色并随备份保存；雨夜舞台按阅读顺序逐字手写展开，窄窗口下纯汉字可竖排；独唱舞台可调节灯光角度、长度与亮度。
- **桌宠小羽**：在「设置 → 个性化」开启。随节奏摇摆踩拍，切歌、收藏、拖进度均有表情互动；开启「飞羽报幕」可在切歌时用羽毛展示歌名与歌手。支持双击播停、滚轮调音量、置顶、安静模式、鼠标穿透及全屏自动隐藏。
- **iPod 迷你窗 & 桌面歌词**：标题栏一键切换 iPod 迷你播放器（转盘调音量、双击切封面/频谱、像素字体滚动）。独立无边框桌面歌词支持 4 种配色、双行/译文显示与点击穿透；macOS 支持菜单栏歌词，关闭主窗可驻留托盘。
- **个性化外观**：黑黄 / 白红双应用图标，浅色 / 深色 / 跟随系统主题，专辑动态取色与顶部环境光；提供柔和磨砂、液态玻璃与无玻璃效果，内置多款中文字体预设与 `Ctrl/⌘ + / -` 界面缩放。

### 多源曲库与音频工作台
- **酷狗音乐**：每日精选、私人 FM（含「小众挖掘」与「高潮速览」）、排行榜、新歌速递、歌单与「因为你喜欢」「好久不见」推荐；登录默认自动尝试领取每日畅听 VIP（可在设置关闭）。
- **网易云音乐**：免登录浏览排行榜与分区新歌速递；扫码登录后支持每日推荐、私人漫游、听歌排行、红心与歌单管理，支持标准至 Hi-Res 音质与逐字 YRC 歌词。
- **音频引擎与音效**：响度均衡、输出增益补偿、智能节奏 / 柔和混音 / 无缝衔接过渡、10 段 EQ、酷狗多音轨音效、空间音效与自定义 IR 脉冲响应导入；播放栏直接切换音频输出设备。

### 歌单、同步与可选 AI
- **智能歌单与离线快照**：内置「遗忘的喜欢」「深夜循环」「那年今日」等可编辑规则；侧栏支持排序、置顶与隐藏，歌单保留本地离线快照。
- **下载、云盘与互联**：支持 FLAC / 320 kbps 批量下载（内嵌封面与双语 `.LRC`）、酷狗云盘批量上传、局域网接力遥控与无损串流、WebDAV 跨网同步，以及[社区扩展插件](https://github.com/HaydenXue/melune-plugins)（见[插件协议](docs/PLUGIN_SPEC.md)）。
- **回响卡片与 Replay**：月报日历、年度特刊、重听/保存歌单/导出海报、JSON 本地备份（不含凭据）及局域网双电脑合并档案。
- **AI 智能服务（默认关闭）**：在「偏好设置 → 智能服务」配置 [OpenCode Go](https://opencode.ai/docs/console/go/) 或兼容 Chat Completions 的服务后，可使用**一句话听歌**、**歌单整理与文字导入**、**AI 歌词翻译**与**昨日回响 / 音乐杂志**。在桌面沉浸舞台点击星光按钮，确认后按界面语言补译歌词。可在同一位置移除本曲 AI 译文。

### 常用快捷键

| 默认快捷键 | 操作 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 快退 / 快进 |
| `⌘/Ctrl + K` | 搜索 |
| `⌘/Ctrl + D` | 开关桌面歌词 |
| `⌘/Ctrl + L` | 定位当前曲目 |
| 按住 `V`（K 歌模式） | 临时切换至原唱 |

> 设置中可自由重绑快捷键，并选择双击曲目时替换队列或仅插播。

## Android 手机端

<p align="center">
  <img src="docs/screenshots/feather/player.jpg" width="34%" alt="Android 播放器">
  &nbsp;&nbsp;
  <img src="docs/screenshots/feather/queue.jpg" width="34%" alt="Android 播放队列">
</p>

- **直觉手势与沉浸歌词**：封面左右滑切歌、下拉跟手收起、轻触切歌词；支持自定义控件自动隐藏时长与播放亮屏，可单独开启锁屏歌词、ColorOS 流体云歌词并逐曲校正词轴。
- **连续 K 歌 & 选句循环练唱**：独立调节人声与伴奏音量、按住听原唱，切歌自动沿用混音（无伴奏曲目自动保留原曲）；歌词页长按拖动选中 1–4 句即可循环播放，配合 0.5× / 0.75× / 1× 倍速练唱。
- **复古 iPod 模式**：播放页一键切换至 iPod 模式，转盘操控播放并在封面与实时频谱间切换。
- **顺手的队列与曲库**：队列支持按歌名/歌手/专辑搜索、长按手柄排序、查看剩余时长与保存为歌单；曲库支持下拉刷新、中英文首字母快速索引，播放页可切音质、查看输出设备与调设备音量。
- **回响卡片与同步到电脑**：在「我的」翻阅每月更换插画的回响卡片并导出海报；与电脑登录同一酷狗账号并在同局域网扫码配对后，手机听歌记录自动同步归档至电脑 Replay。

## 下载与安装

| 平台 | 安装包（v1.3.2） | 安装说明 |
| --- | --- | --- |
| macOS 12+ · Apple Silicon | [DMG](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 打开镜像拖入「应用程序」。采用临时签名，未经 Apple 公证。 |
| Windows x64 | [EXE](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 运行向导安装。安装包未签名，Windows 可能提示未知发布者。 |
| Android 6.0+ | [APK](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 直接打开安装。若与旧版签名不同，请先备份数据再卸载旧版。 |

桌面端可在「设置 → 关于 Feather」中查看版本信息并点击「检查更新」获取最新正式版。

<details>
<summary>技术细节与隐私说明</summary>

- **网易云跟唱匹配**：当网易云曲目仅提供逐行歌词时，「音你而在」会按歌名与歌手在酷狗检索逐字歌词并核对录音版本。开启 K 歌后音源与歌词切换至酷狗（无需登录酷狗），退出时无缝回到网易云原曲当前进度。
- **AI 数据范围**：AI 服务默认关闭，仅在用户主动触发测试或生成时发送请求。按功能接收需求描述、候选曲目信息、粘贴文本或最多 24 首听歌摘要。歌词翻译仅发送待翻译的行号与正文，每批最多 40 行，服务商可能收费。API Key 与生成结果均在本机加密存储。
- **内置接口与独立性**：桌面端内置 [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) 作为网易云接口层，酷狗与网易云登录态各自在本机加密保存、互不共享。Feather 是独立第三方开源客户端，与酷狗音乐和网易云音乐均无隶属关系。
- **本地优先**：播放统计、歌单缓存、设置与 AI 记录按平台与账号分开保存在本机；Replay 局域网同步在设备间直连完成。

</details>

<details>
<summary>从源码构建与测试</summary>

环境要求：Rust 稳定版、Node.js 22+、pnpm。macOS 需安装 Xcode Command Line Tools；Windows 需安装 Visual Studio「使用 C++ 的桌面开发」工作负载与 WebView2 运行时。仓库包含 `server` 子模块，克隆时请带 `--recurse-submodules`：

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

打包命令（DMG / APK 验证通过后会移至项目根目录，每种格式只保留最新一份）：

| 平台 | 构建命令 | 产物 |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather-<版本号>.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |
| Android ([JDK 21 · SDK 35 · NDK 27](CONTRIBUTING.md)) | `pnpm apk:debug` / `pnpm apk:release` | `Feather-<版本号>.apk` |

代码检查与测试：

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## 致谢与许可

Feather 基于 Hayden Xue 与贡献者开发的 [弥音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5，沿用 [GPL-3.0-only](LICENSE) 开源许可，液态玻璃、悬浮歌词与音频引擎均构建于原项目之上。完整致谢见[第三方依赖声明](THIRD_PARTY_NOTICES.md)。

感谢 [Sonify](https://github.com/XiaoZhi0729/Sonify) 为 Android 播放界面、手势交互与字母索引提供的设计参考；回响卡片翻页与回落动效参考了 [SPW-Echo](https://github.com/GaBoron/SPW-Echo)（MIT 许可见[第三方声明](THIRD_PARTY_NOTICES.md#spw-echo)）。

使用歌曲下载功能请遵守各平台服务条款，仅保存自己有权保存的内容，并请遵守[原项目的「严禁倒卖」声明](https://github.com/HaydenXue/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.md)。

如果 Feather 让你的听歌体验更愉悦，欢迎点一颗 Star，或通过 [Issues](https://github.com/Pankiller1/Feather/issues) 反馈问题与想法。
