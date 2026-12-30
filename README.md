<p align="center">
  <img src="design/feather-air/line/Feather.png" width="96" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center">给歌词、黑胶和安静听歌的时间留了一大块地方的桌面播放器。</p>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 及以上 Apple Silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
</p>

Feather 是一款 macOS 和 Windows 上的音乐播放器，接的是酷狗音乐和网易云音乐，本机音乐也能听。技术栈是 Tauri + Vue，音频部分用 Rust 写，所以解码、切歌过渡、输出设备切换这些都不经过浏览器。

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="「我怀念的」黑胶舞台">
</p>

## 下载

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg"><img src="https://img.shields.io/badge/下载-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="下载 macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe"><img src="https://img.shields.io/badge/下载-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="下载 Windows EXE"></a>
</p>

| 平台 | 安装包 | 安装方法 |
| --- | --- | --- |
| macOS 12 及以上 · Apple Silicon | [DMG 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 打开镜像，把 Feather 拖进「应用程序」。应用是临时签名，没做 Apple 公证。 |
| Windows x64 | [EXE 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 运行安装包按提示装即可。安装包没有数字签名，Windows 可能提示发布者未知。 |

[1.2.4 发行说明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.4) · [全部版本](https://github.com/Pankiller1/Feather/releases)

## 为什么会做这些功能

### 歌词是主角

Feather 的沉浸舞台有八种布局，名字起得都比较私人：字字句句、为你写诗、我怀念的、独家记忆、词不达意、浪漫血液、音你而在、雨一直下。你可以按自己的习惯重排顺序，只把常用的留在快捷菜单里。

「词不达意」会把歌词一个字一个字点亮；「我怀念的」配一张会转的黑胶；「雨一直下」把歌词放在雨夜街景里，雨势和字号都能调。歌词有译文或罗马音时会一起显示，词轴偏了可以微调，字渲染得好不好看也有得选（逐字卡拉 OK 或经典逐行高亮）。

听高兴了想分享一句，舞台顶部的按钮可以直接挑 1–4 句歌词做成 1080P 海报。

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="「独家记忆」封面长廊">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="「音你而在」K 歌">
</p>

### 能真的唱起来的「音你而在」

在「音你而在」里点 K 歌，它会给你一份双轨混音：人声和伴奏各自一个滑块，想保留一点人声跟着唱、还是想纯伴奏都可以。唱到熟的地方想对比一下原唱，按住 `V` 就行，松开回到你的混音。

有个细节比较费工夫：网易云的有些歌只有逐行歌词。这个舞台会拿歌名和歌手去酷狗找逐字时间轴，对得上就一起切过去唱；退出 K 歌时，再从刚才的位置接回网易云的原曲。不需要登录酷狗。

### 两个平台各管各的，互不打扰

酷狗和网易云可以同时登录，侧栏顶部一键切换，重启后还是你上次选的那个。两边切过去再切回来，原来的队列和播放进度还在。

网易云这边是扫码登录（用网易云音乐 App 扫），不用另外部署服务。能做的事包括：每日推荐、私人漫游、推荐新歌、听歌排行，搜歌和搜歌单，管理自己的歌单——新建、改名、加歌减歌、收藏别人的歌单，「我喜欢的音乐」也可以直接点红心。音质可选标准、极高、无损和 Hi-Res，播放器上显示的是实际拿到的音质。歌词支持逐行（LRC）和逐字（YRC）。有一点我们刻意做得很固执：只播放当前账号有完整播放权限的歌，遇到只能试听或不能播的，不会偷偷给你换到别的平台。

酷狗账号多了一些日常入口：每日精选、私人 FM、排行榜、新歌速递、我的歌单。私人 FM 除了按口味推，还有「小众挖掘」专门翻冷门私藏，和「高潮速览」直接把你带到副歌。登录酷狗后默认每天会试着领一次畅听 VIP——这个权益以酷狗返回为准，不想要可以在设置里搜「自动领取酷狗 VIP」关掉。

首页还有些不吵的小心思：「因为你喜欢」根据你最近反复听的歌推一些相近的，标题下面会写明依据；「好久不见」每天从收藏里翻出一首很久没听的歌，告诉你它离上次听已经过了多少天。

### 不把整个屏幕占满，也是听歌

不是每次听歌都想开全屏。

标题栏可以把主界面换成 iPod 迷你播放器：拖动转盘调音量，双击屏幕在封面和频谱之间切，像素字体的歌名会慢慢滚。它还能置顶显示，挂在别的窗口上面。

桌面悬浮歌词是一块独立的置顶无边框小窗，支持双行（当前句 + 下一句或译文）、四种配色、拖动定位，锁定之后鼠标直接穿透，不会挡住你点别的东西。macOS 上还可以只让歌词出现在菜单栏里，安静得多。关掉主窗口时，Feather 可以留在系统托盘继续放歌，右键托盘图标就能切歌或退出。

键盘也照顾到了：空格播放/暂停、方向键快退快进、`⌘/Ctrl + K` 搜索、`⌘/Ctrl + D` 开关悬浮歌词、`⌘/Ctrl + L` 定位当前播放的歌。所有快捷键都能在设置里重新录制。双击歌单里的歌是替换整个队列还是只插播这一首，同样可以选。

### 耳朵听到的部分

音频链路是 Rust 写的流式播放，FLAC、MP3、OGG 这些可以边加载边播，不用等整首下完。

切歌时最怕忽大忽小、或者硬生生截断。响度均衡会自动平衡不同专辑之间的音量差，高阻耳机或偏轻的录音还有输出增益补偿可用。过渡有几种脾气：「智能节奏」顺着曲尾平滑接下一首，「柔和混音」做双轨淡入淡出，「无缝衔接」留给现场专辑和 DJ Set，也可以直接关掉。

均衡器是十段的，带 12 组预设，人声、低音、古典、夜间之类的都现成。酷狗的多音轨歌曲音效可以在这里直接切，空间音效除了市场里那些，还支持导入自己的 IR 文件做卷积混响。听歌途中换耳机或音箱，不用重开播放，直接在播放栏切输出设备。

### 歌单、下载、云盘和家里的 NAS

智能歌单是用条件攒出来的，自带的几个配方还挺像人：「遗忘的喜欢」捞 90 天没听的红心，「深夜循环」挑晚上十点到凌晨五点的常听，「那年今日」找去年这个月听过的歌。这些配方都能改，也可以自己写规则和排序。

歌单多起来以后，侧栏的顺序、置顶和隐藏都可以自己调；歌单可以按添加顺序、曲名排序。离线快照会把歌单留在本机，断网时也能打开。

**下载管理**支持从歌单或当前队列批量挑歌，FLAC 或 320k 自选，1–4 个并发，内嵌封面、双语 `.LRC` 歌词，按歌单建子文件夹，下不动的歌可以换源重下。**音乐云盘**页面可以把本地音频上传到酷狗云盘，也能挑文件夹批量传、做匹配上传。

如果你在家里有 NAS 或者几台电脑：「局域网接力」能发现和连接同一网络里的其他设备，看对方的队列、远程播放或暂停、切歌，也能把家里的无损曲库串流过来听；「跨网 WebDAV 云同步」用来在不同网络之间同步数据。扩展商店用的是 [MELUNE 目录](https://github.com/HaydenXue/melune-plugins)，里面的插件不少也是围绕歌单导入、曲库这些场景做的。想写插件的话可以看[插件协议](docs/PLUGIN_SPEC.md)。

### Replay 档案：听你这一年是怎么过来的

Feather 会在本机记听歌统计，按月、季度、年度整理成 Replay。你可以拆开月报一页页看：这个月听了多少天、哪首歌听了最多遍、这个月从哪首歌开始——也可以只导一张海报留个纪念。统计和偏好设置能导出成 JSON 备份，备份里不含登录凭据。

有两台电脑的人大概会喜欢这个：同一局域网里，两台登录同一酷狗账号的 Feather 可以用配对码配对，把各自的 Replay 档案合在一起，不用手工导来导去。

### AI 是可选的，默认关着

「偏好设置 → 智能服务」里可以接 [OpenCode Go](https://opencode.ai/docs/console/go/) 或任何兼容 Chat Completions 的服务，填好 API Key 测一下就能用。用法大概是这么几种：

- 「一句话听歌」：说人话就行，比如「从收藏里挑 45 分钟适合夜间开车的歌」，先看预览再决定要不要建歌单；
- 整理收藏、从一段文字（比如聊天记录里抄来的歌名清单）里还原出歌单；
- 舞台导演：给某首歌编一套灯光和舞台变化，按时间点试听调整，编排存在本机、切歌时保留你选的舞台；
- 昨日回响和音乐杂志：拿你的听歌记录问「我夜里常听谁？」，或者生成一期可以重读的杂志，封面能导成 PNG。

AI 的密钥和生成结果在本机加密保存。测试连接和主动生成会消耗服务额度、可能产生费用；服务商根据你用的功能会收到需求描述、候选曲目信息或听歌摘要。舞台导演默认只用曲目信息和歌词时间，歌词正文要你单独授权才会发。

### 本地音乐

把音频文件直接拖进窗口就能播，支持的格式挺杂：FLAC、MP3、WAV、M4A、AAC、OGG、Opus、ALAC，以及 DSD 的 `.dsf`、`.dff`。扫描文件夹之后，可以按歌曲、收藏、专辑、歌手、文件夹几种方式翻，封面会自动去补齐，也能按格式筛。专辑里的曲目顺序按碟号和音轨号排，不会乱。

### 外观

浅色、深色、跟随系统三种主题，强调色可以固定也可以跟着专辑封面变，顶缘还有一层随专辑色变化的微氛围光晕。界面字体除了系统默认，还给了苹方、思源黑体、鸿蒙黑体和霞鹜文楷等预设选项（调用本机已装的字体），用 `Ctrl/⌘` 加减号可以缩放整个界面。播放栏的玻璃效果可以关掉、用柔和磨砂，或者开液态玻璃——折射效果做得比较足，觉得晃眼就换磨砂。

<details>
<summary>技术细节与隐私说明</summary>

**跟唱原理**　网易云歌曲只有逐行歌词时，「音你而在」用歌名和歌手在酷狗搜索逐字歌词并核对版本。开启 K 歌后音源和歌词一起切到酷狗，退出时从当前进度继续播放网易云原曲。

**AI 数据边界**　AI 默认关闭。测试连接和生成请求由你主动触发。根据所用功能，服务商会收到你的需求、候选曲目信息、粘贴的文字或听歌摘要（每次最多 24 首）。舞台导演只有你单独开启后才发送歌词正文。

**内置依赖**　桌面端内置 [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) 作为网易云接口层，网易云登录信息在本机单独加密保存，不会跨平台复用。酷狗的登录态同样保存在本机。Feather 是独立的第三方客户端，与酷狗和网易云音乐均无隶属关系。

**本地优先**　播放统计、歌单缓存、设置和 AI 生成记录都存在本机，按平台和账号分开。Replay 的局域网同步走两台电脑之间的直连。

</details>

<details>
<summary>从源码构建</summary>

需要 Rust 稳定版、Node.js 22 或更高版本和 pnpm。macOS 要装 Xcode 命令行工具，Windows 要装 Visual Studio 的「使用 C++ 的桌面开发」工作负载和 WebView2 运行时。`server` 是个子模块，克隆时记得一起拉。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

退出开发模式后，在仓库根目录执行对应平台的打包命令。macOS 的镜像验证通过后，项目根目录只保留最新的 `Feather.dmg`。

| 平台 | 构建命令 | 产物 |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

改完代码跑一遍检查：

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## 来源与许可

Feather 基于 Hayden Xue 和贡献者开发的 [弥音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 改出来的桌面分支，沿用 [GPL-3.0-only](LICENSE)。播放页的液态玻璃、悬浮歌词和音频引擎里有相当一部分来自原项目的底子，感谢原作者和所有[第三方依赖的维护者](THIRD_PARTY_NOTICES.md)。

歌曲下载请遵守相应服务的使用条款，只保存自己有权保存的内容。另见[原项目的「严禁倒卖」声明](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.md)。

用着顺手的话，欢迎点个 Star，或者去 [Issues](https://github.com/Pankiller1/Feather/issues) 提问题和想法。
