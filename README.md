<p align="center">
  <img src="design/feather-air/line/Feather.png" width="120" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a></p>

Feather 是一款面向 macOS 和 Windows 的开源音乐播放器。你可以从本地文件夹开始听歌，点一下播放栏的封面，把整个窗口留给歌词、黑胶唱片或专辑封面。

## 下载 Feather 1.0.2

| 平台 | 安装包 | 安装方法 |
| --- | --- | --- |
| macOS 12 及以上 · Apple Silicon | [下载 DMG](https://github.com/Pankiller1/Feather/releases/download/feather-v1.0.2/Feather_1.0.2_aarch64.dmg) | 打开镜像，将 Feather 拖入「应用程序」。应用采用临时签名，未经 Apple 公证。 |
| Windows x64 | [下载 EXE](https://github.com/Pankiller1/Feather/releases/download/feather-v1.0.2/Feather_1.0.2_x64-setup.exe) | 双击安装包，按向导完成安装。安装包未经数字签名，Windows 可能会提示发布者未知。 |

[发行说明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.0.2) · [最新发布](https://github.com/Pankiller1/Feather/releases/latest)

## 1.0.3 源码版新功能

在 **偏好设置 → 智能服务** 中开启 AI，输入 [OpenCode](https://opencode.ai/docs/console/models/) API Key，测试连接并保存。也可以配置兼容 Chat Completions 的服务。AI 默认关闭，测试和生成可能产生费用。密钥在桌面端本机加密保存。

- 点沉浸舞台上的星光按钮，让 **AI 舞台导演** 为当前歌曲分段编排灯光。编排按歌曲和舞台保存，切歌时保留所选模式。默认只发送曲目信息、灯光要求和歌词时间，分享歌词正文需单独开启。
- 从首页或 Replay 打开 **昨日回响**，问问自己最近常听什么。进入 Replay 的 **音乐杂志**，可以生成周刊、月刊或年刊并导出封面。生成时会发送问题和听歌摘要，最多列出 24 首歌。
- 标题栏新增 **iPod 迷你播放器**。沿转盘拖动调节音量，双击屏幕切换封面与频谱。「音你而在」的 Flow 背景也调低了高亮颜色的亮度。

## 主要功能

| 功能 | 可以做什么 |
| --- | --- |
| **本地音乐库** | 拖入 FLAC、MP3、WAV 等音频文件即可播放。扫描文件夹后，Feather 会读取内嵌封面和标签，方便你按专辑、歌手或文件夹浏览。 |
| **发现音乐** | 从每日精选、私人 FM、排行榜和新歌速递找歌，也可以搜索歌曲、歌手、专辑和歌单。 |
| **首页推荐** | 登录后，「因为你喜欢」根据近 7 天反复听过的歌或收藏推荐相关歌曲。想重温旧爱，可以在「好久不见」里点「再听一次」，重听至少 90 天没听的收藏。 |
| **播放队列** | 主窗口和迷你播放器按播放顺序显示队列和剩余时间。可以插播、拖动排序、撤销移除，或清空待播让当前歌曲播完再停。随机播放时按上一首会回到刚听过的歌。 |
| **智能歌单** | 打开「最近上瘾」听近七天常听的歌，或按歌手、喜欢、收听次数等条件自建规则。队列与 Replay 保存的歌单保留原顺序，和自建规则一起按账号保存在这台电脑上。 |
| **界面偏好** | 在「系统设置 → 外观与排版」调整歌曲列表密度，隐藏、置顶或移动侧栏入口。也可以搜索设置项，直接跳到对应选项。 |
| **曲目衔接与定时** | 听现场专辑时可选无缝衔接，混播歌单时可选淡入淡出。支持 0.75× 到 2× 五档倍速，可在本曲结束或 15、30、60 分钟后停止播放。 |
| **声音调节** | 用十段均衡器调整低音、人声和高频。开启响度均衡，减少不同专辑之间的音量落差，也可以导入本地脉冲响应文件来模拟不同空间的听感。 |
| **沉浸舞台** | 八种布局支持逐行或逐字高亮和时间偏移。「柔光诗篇」默认使用行楷和英文斜体，极简羽毛笔跟随逐字歌词。点 **Aa** 可切回「经典柔光」。 |
| **雨一直下** | 雨夜街景融入专辑封面的色调，手写歌词在雾面玻璃上随歌声显现，唱完渐渐隐去。点 **Aa** 可调节字号，或在毛毛雨、绵绵雨和大雨之间切换。 |
| **音你而在** | 跟唱时，两行歌词在画面下方左右错开，唱过的字随进度变色。前奏或较长的间奏结束前 3 秒，三个圆点每秒熄灭一个，提示你何时开唱。 |
| **桌面歌词** | 拖动悬浮歌词到合适的位置，锁定后鼠标可穿透词窗。第二行可显示下一句，有译文时也能对照阅读。 |
| **Replay 档案** | 按月、季度或年度查看听歌时长、常听时段、歌曲与歌手排行，播放整期歌曲或导出海报。新记录听满 30 秒或半首歌即计一次，取较短者。可选局域网同步支持同一账号的电脑共享统计档案。 |

## 从一首歌开始

1. 在侧栏打开 **本地音乐 → 添加扫描目录**，选中存放音乐的文件夹。
2. 播放一首歌，点击底部播放栏的专辑封面，进入沉浸舞台。
3. 想跟着唱，可以在舞台顶部的模式菜单里选择 **音你而在**（原名 KTV）。Flow 用专辑封面的配色生成缓慢流动的渐变背景，画面上方的 Feather 霓虹灯牌带有呼吸效果。

「双栏沉浸」和「柔光诗篇」适合边听边读歌词。「独角戏」会按演唱进度逐字点亮歌词，近、远两层倒影依次跟上，唱过的字保持明亮直到整句淡出。没有逐字时间时，歌词会整句显示。「粉墨登场」让整句歌词和可选译文一起亮相，每句搭配一块单色喷漆涂鸦。想看唱片和封面，可以切到「黑胶舞台」或「封面长廊」。

在 Feather 中按 `⌘ D`（Windows 用 `Ctrl+D`）开关桌面歌词，按 `⌘ K`（Windows 用 `Ctrl+K`）搜索，按空格暂停或继续播放。想回顾这个月常听的歌，可以打开侧栏的 **Replay 档案**。

## 扩展与在线服务

登录酷狗账号后可以访问云端歌单和私人音乐云盘。Feather 是独立的第三方客户端，与酷狗官方无隶属关系。

**扩展插件 → 桌面扩展商店** 使用 [MELUNE 的桌面目录](https://github.com/HaydenXue/melune-plugins)，可用扩展会随上游更新。Feather 按 MELUNE 2.8.5 的接口版本判断插件兼容性。导入本地插件前，请确认来源和权限。开发者可查阅[插件协议](docs/PLUGIN_SPEC.md)。

## 从源码构建

安装 Rust 稳定版、Node.js 22 或更高版本和 pnpm。macOS 需要 Xcode 命令行工具，Windows 需要 Visual Studio 的「使用 C++ 的桌面开发」工作负载和 WebView2 运行时。克隆时请一并拉取 `server` 子模块。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

退出开发模式后，在项目根目录运行对应平台的命令。构建产物位于 `src-tauri/target/release/bundle/`。

| 平台 | 构建命令 | 产物 |
| --- | --- | --- |
| macOS | `npx @tauri-apps/cli@2 build --bundles app,dmg --ci` | `macos/Feather.app`, `dmg/*.dmg` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `nsis/*-setup.exe` |

### 运行测试

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 来源与许可

Feather 基于 Hayden Xue 和贡献者开发的 [弥音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5，沿用 [GPL-3.0-only](LICENSE)。感谢原项目及[第三方依赖的维护者](THIRD_PARTY_NOTICES.md)。

歌曲下载请遵守相应服务的使用条款，仅保存已获授权的内容。另见[原项目的「严禁倒卖」声明](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.md)。
