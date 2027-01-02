<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="96" alt="Feather (黑黄)">
  <img src="src-tauri/icons/white-red-256.png" width="96" alt="Feather (白红)">
</p>

<h1 align="center">Feather 羽·音</h1>

<p align="center">支持沉浸式歌词、黑胶唱片与双轨 K 歌的音乐播放器</p>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 及以上 Apple Silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
  <img src="https://img.shields.io/badge/Android-6%2B-26734D?style=flat-square&logo=android" alt="Android 6+">
</p>

Feather 是一款开源音乐播放器。macOS 和 Windows 桌面端支持酷狗音乐、网易云音乐和本地曲库，使用 Tauri、Vue 和 Rust 原生音频引擎。Android 手机端支持酷狗音乐，可将听歌记录同步到电脑。

<p align="center">
  <img src="docs/screenshots/feather/poem.jpg" width="100%" alt="「为你写诗」沉浸歌词舞台">
</p>

## 下载

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg"><img src="https://img.shields.io/badge/下载-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="下载 macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe"><img src="https://img.shields.io/badge/下载-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="下载 Windows EXE"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk"><img src="https://img.shields.io/badge/下载-Android%20APK-26734D?style=for-the-badge&logo=android" alt="下载 Android APK"></a>
</p>

| 平台 | 安装包 | 安装方法 |
| --- | --- | --- |
| macOS 12 及以上 · Apple Silicon | [DMG 1.3.2](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 打开镜像，将 Feather 拖入「应用程序」。应用采用临时签名，未经 Apple 公证。 |
| Windows x64 | [EXE 1.3.2](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 运行安装包并按向导完成安装。安装包未签名，Windows 可能提示发布者未知。 |
| Android 6.0+ | [APK 1.3.2](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 打开 APK，按系统提示安装。如果旧版签名不同，请先备份数据，再卸载旧版。 |

[1.3.2 发行说明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.3.2) · [全部版本](https://github.com/Pankiller1/Feather/releases)

在桌面端的「设置 → 关于 Feather」中可查看并复制版本信息。点击「检查更新」可查询适用于当前系统和架构的正式版，并前往 GitHub Releases 下载安装包。

## Android 手机端

<p align="center">
  <img src="docs/screenshots/feather/player.jpg" width="36%" alt="Android 播放器">
  <img src="docs/screenshots/feather/queue.jpg" width="36%" alt="播放队列">
</p>

在大封面上左右滑动切歌，下拉收起播放器。轻触封面查看歌词，可调节控件自动隐藏时间，或在播放时保持亮屏。

- **选句循环**　长按歌词，拖动选取连续 1 至 4 句，松开后循环播放。练习时可切换 0.5、0.75 或 1 倍速。
- **iPod 播放器**　在播放页切换至 iPod 模式，使用转盘控制播放，并在专辑封面与实时频谱之间切换。
- **播放队列**　按歌曲、歌手或专辑搜索，长按右侧手柄拖动排序，查看剩余时长，或把当前队列保存为歌单。
- **曲库**　在首页、「我的」和歌单详情页下拉刷新。按歌名或艺人排序后，可用字母索引快速定位中文和外文歌曲。
- **音质与输出**　在播放页选择音质、查看当前输出设备和调整设备音量。可用选项取决于歌曲权限和系统支持。
- **系统歌词**　可单独开启锁屏歌词和 ColorOS 流体云歌词，并按歌曲校正歌词时间。

开启连续 K 歌后，可分别调整人声和伴奏音量，按住听原唱。下一首沿用当前混音。遇到没有可用伴奏的歌曲时，播放器保留原曲。

**将听歌记录传到电脑**　两端登录同一酷狗账号，连接同一局域网。在电脑的「Replay → 局域网同步」中选择「配对手机」，再到手机的「设置 → 账号与同步」扫码或输入配对码。配对后，手机自动向电脑发送听歌记录和曲目详情。电脑档案不会回传，解除配对后已归档的记录仍会保留。

## 桌面端功能

### 沉浸舞台与歌词

点击播放栏的封面可进入沉浸舞台。九种舞台支持自定义排序，常用布局可加入快捷菜单。

「消散对白」将对唱歌词分列左右。可以选中连续几句手动分配角色，或交换两侧。角色分配会随本地备份保存。「一眼万年」可在长廊与封存之间切换，独唱舞台可调节灯光角度、长度和亮度。

在黑胶舞台中，点击唱片中心可播放或暂停，拖动外圈可搓碟。拖动唱针可调整播放进度，将唱针移回支架即可暂停。

雨夜场景中的手写歌词按阅读顺序逐字展开，长句自动换行。窄长窗口中的纯汉字歌词可纵向排列。

歌词支持译文、罗马音、时间偏移校正，以及逐字卡拉 OK 和经典逐行高亮。通过舞台顶部的分享按钮，可选择 1–4 句歌词生成 1080p 海报。

### 双轨 K 歌

在「音你而在」中开启 **K 歌** 后，可分别调节人声和伴奏音量，或将人声音量调至零以使用纯伴奏。按住 `V` 可临时切换至原唱，松开后恢复当前混音。

对于仅提供逐行歌词的网易云歌曲，Feather 会按歌名和歌手在酷狗检索逐字歌词并核对录音版本。匹配成功后，开启 K 歌可同时切换至酷狗音源与歌词，无需登录酷狗。退出时，网易云原曲从当前进度继续播放。

### 音乐平台与账号

酷狗音乐与网易云音乐支持同时登录。通过侧栏顶部切换平台时，各平台独立保留播放队列和进度。应用重启后恢复上次选择的平台。

**本地音乐**　拖入音频文件直接播放，或扫描文件夹，按歌手和专辑浏览曲库。

**网易云音乐**　无需登录即可浏览「排行榜」和「新歌速递」。按名称查找榜单，预览热门榜单的前三首歌，或直接播放整榜。新歌可按华语、欧美、韩国和日本分区浏览，再按歌名、歌手或专辑筛选。

用网易云音乐 App 扫码登录后，可以收听每日推荐和私人漫游、查看个人听歌排行、管理喜欢的歌曲和歌单。若侧栏没有「排行榜」，展开侧栏，在「发现」旁的菜单勾选「显示排行榜」。

音质选项包括标准、极高、无损和 Hi-Res，播放栏显示实际音质。歌词支持逐行 LRC 和逐字 YRC。常规播放仅限当前账号具有完整播放权限的歌曲。遇到仅可试听或不可用的曲目时，播放器不会自动切换平台。

**酷狗音乐** 提供每日精选、私人 FM、排行榜、新歌速递和我的歌单。私人 FM 除个性化推荐外，还提供「小众挖掘」和「高潮速览」，分别用于发现冷门曲目和试听副歌。登录后默认每日尝试领取畅听 VIP，实际权益以酷狗返回结果为准。可在设置中搜索并关闭「自动领取酷狗 VIP」。

首页的「因为你喜欢」根据近期反复播放的歌曲推荐相关曲目，并显示推荐依据。「好久不见」每天从收藏中选取一首久未播放的歌曲，显示距上次播放的天数。

### 桌宠小羽

在「设置 → 个性化」中开启「在桌面显示小羽」。小羽会随慢歌轻摇、随快歌踩拍，并在切歌、收藏歌曲或拖动进度条时呈现不同的表情和动作。

开启「飞羽报幕」后，切歌时小羽会用羽毛展示歌名和歌手。默认显示 3 秒，长标题滚动时自动延长。

双击小羽可播放或暂停，滚动鼠标滚轮可调节音量，长按拖动可调整位置。设置中可调整大小、置顶、开启安静模式或鼠标穿透，也可设置在全屏或沉浸舞台中自动隐藏。

### 迷你播放器、桌面歌词与快捷键

通过标题栏可切换至 iPod 迷你播放器。拖动转盘调节音量，双击屏幕切换专辑封面与频谱。迷你播放器支持窗口置顶和像素字体长歌名滚动显示。

桌面歌词使用独立的无边框置顶窗口，支持四种配色和拖动定位。第二行可显示下一句或译文，锁定后鼠标点击可穿透窗口。macOS 还支持在菜单栏显示歌词。关闭主窗口后，可选择在系统托盘继续播放，通过托盘右键菜单切歌或退出。

| 默认快捷键 | 操作 |
| --- | --- |
| 空格 | 播放或暂停 |
| 左右方向键 | 快退或快进 |
| `⌘/Ctrl + K` | 搜索 |
| `⌘/Ctrl + D` | 开关桌面歌词 |
| `⌘/Ctrl + L` | 定位当前曲目 |

设置中可重新绑定快捷键，并指定双击歌单曲目时替换播放队列或仅插播所选歌曲。

### 音频引擎与音效

Rust 音频引擎支持 FLAC、MP3 和 OGG 等格式的流式播放。响度均衡可减小不同专辑之间的音量差异，输出增益补偿适用于高阻抗耳机或音量偏低的录音。

曲目过渡支持「智能节奏」「柔和混音」和「无缝衔接」，也可关闭过渡效果。「智能节奏」根据曲尾调整衔接，「柔和混音」采用双轨淡入淡出，「无缝衔接」适用于现场专辑和 DJ Set。

十段均衡器提供人声、低音、古典、夜间等 12 组预设。支持切换酷狗多音轨歌曲音效、使用音效市场提供的空间音效，以及导入脉冲响应（IR）文件进行卷积混响。播放期间可直接在播放栏切换耳机或扬声器。

### 歌单、下载与网络存储

**智能歌单** 根据筛选条件和排序规则自动生成。可编辑预设或自定义规则。例如，「遗忘的喜欢」收录 90 天未播放的红心歌曲，「深夜循环」汇总 22:00 至次日 05:00 的常听曲目，「那年今日」收录去年同月播放过的歌曲。

侧栏项目支持排序、置顶和隐藏。歌单可按添加顺序或曲名排序，离线快照可在断网时保留歌单内容供浏览。

- **下载管理** 支持从歌单或队列批量选择歌曲，提供 FLAC 和 320 kbps 选项，可设置 1–4 个并发任务。支持内嵌封面、双语 `.LRC` 歌词、按歌单建立子文件夹及切换来源重试。
- **音乐云盘** 支持上传本地音频至酷狗云盘，可按文件夹批量上传或匹配已有曲目。
- **局域网接力** 可发现并连接同一网络中的设备，查看远端队列、控制播放和切歌，并串流播放无损曲库。不同网络间的数据同步可使用 WebDAV。
- **扩展商店** 使用 [社区插件目录](https://github.com/HaydenXue/melune-plugins)，提供歌单导入、曲库管理等扩展。开发说明见[插件协议](docs/PLUGIN_SPEC.md)。

### 回响卡片与 Replay

<p align="center">
  <img src="docs/screenshots/feather/echo-calendar.jpg" width="78%" alt="十二月听歌日历">
</p>

翻开月刊，日历会标出听过歌的日子。点选日期查看当天的听歌时长与播放次数。年度特刊收录最常听的歌、常听时段和每月代表曲目。

Android 端从「我的」第一栏进入「回响卡片」，横幅插画每月更换。左右滑动挑选月报或年度特刊，也可轻点右上角按年份查找。点开封面后左右滑动翻页，在封底重听本期歌曲或将海报保存到相册。卡片只使用当前账号在这台手机上的听歌记录，游客记录单独保存。还没有记录时，可以翻阅示例卡片。

Feather 在本机记录播放统计。桌面端的「回响卡片」按年陈列月度卡片和年度特刊，可在侧边栏设置中隐藏、排序或置顶。点开封面即可翻阅，按左右方向键翻页，按 Esc 收起。封底支持重听、保存歌单和导出海报。当月和当年可预览，已结束月份的卡片保存在本机。播放统计、对白角色分配和偏好设置可备份为 JSON 文件，备份不包含登录凭据。

同一局域网内登录同一酷狗账号的两台电脑，可通过配对码建立连接并合并 Replay 档案。

### AI 功能与数据使用

AI 功能默认关闭。在 **偏好设置 → 智能服务** 中选择 [OpenCode Go](https://opencode.ai/docs/console/go/) 或兼容 Chat Completions 的服务，填写 API Key 并测试连接。

- **一句话听歌** 根据自然语言描述筛选曲目。例如，输入「从收藏里挑 45 分钟适合夜间开车的歌」，预览后再保存歌单。
- **歌单整理与文字导入** 支持分类整理收藏，或从粘贴的歌名清单中匹配曲目并生成歌单。
- **舞台导演** 按歌曲编排灯光和舞台变化，支持按时间点预览和调整。编排保存在本机，切歌时保留所选舞台。
- **昨日回响与音乐杂志** 支持查询夜间常听歌手等播放统计，或生成听歌杂志并将封面导出为 PNG。

密钥和生成结果在本机加密保存。测试连接和生成内容可能消耗服务额度或产生费用。各功能发送的数据范围见下方隐私说明。

### 界面外观

应用图标提供黑黄和白红两种配色。提供浅色、深色和跟随系统三种主题。强调色可固定或从专辑封面提取，窗口顶部的环境光随专辑配色变化。播放栏可选择柔和磨砂、液态玻璃或关闭玻璃效果。

字体选项包括系统默认字体及本机已安装的苹方、思源黑体、鸿蒙黑体和霞鹜文楷等字体。按住 `Ctrl/⌘` 并使用加号或减号可缩放界面。

<details>
<summary>技术细节与隐私说明</summary>

**跟唱原理**　网易云歌曲只有逐行歌词时，「音你而在」用歌名和歌手在酷狗搜索逐字歌词并核对版本。开启 K 歌后音源和歌词同步切换至酷狗，退出时从当前进度继续播放网易云原曲。

**AI 数据范围**　测试连接和生成请求由用户主动触发。服务商根据功能接收需求描述、候选曲目信息、粘贴的文字或听歌摘要（每次最多 24 首）。舞台导演默认仅使用曲目信息和歌词时间，发送歌词正文需单独授权。

**内置依赖**　桌面端内置 [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) 作为网易云接口层，网易云登录信息在本机单独加密保存，不会跨平台复用。酷狗的登录态同样保存在本机。Feather 是独立的第三方客户端，与酷狗和网易云音乐均无隶属关系。

**本地优先**　播放统计、歌单缓存、设置和 AI 生成记录按平台和账号分别存储在本机。Replay 通过局域网在两台电脑之间直接同步。

</details>

<details>
<summary>从源码构建</summary>

构建环境需要 Rust 稳定版、Node.js 22 或更高版本及 pnpm。macOS 需安装 Xcode 命令行工具，Windows 需安装 Visual Studio 的「使用 C++ 的桌面开发」工作负载和 WebView2 运行时。克隆仓库时需包含 `server` 子模块。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

退出开发模式后，在仓库根目录执行对应平台的打包命令。DMG 和 APK 验证通过后移至项目根目录，每种格式只保留最新打包的一份。

| 平台 | 构建命令 | 产物 |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather-<版本号>.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |
| Android ([JDK 21 · SDK 35 · NDK 27](CONTRIBUTING.md)) | `pnpm apk:debug` / `pnpm apk:release` | `Feather-<版本号>.apk` |

代码检查与测试

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## 来源与许可

Feather 基于 Hayden Xue 和贡献者开发的 [弥音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5，沿用 [GPL-3.0-only](LICENSE) 许可。液态玻璃、悬浮歌词和音频引擎均以原项目为基础。感谢原作者及[第三方依赖的维护者](THIRD_PARTY_NOTICES.md)。

感谢 [Sonify](https://github.com/XiaoZhi0729/Sonify) 为 Android 播放界面、手势交互和歌单索引提供设计参考。回响卡片的翻页与回落动画参考了 [SPW-Echo](https://github.com/GaBoron/SPW-Echo)，相关 MIT 许可见[第三方声明](THIRD_PARTY_NOTICES.md#spw-echo)。

歌曲下载请遵守相应服务的使用条款，只保存自己有权保存的内容。另见[原项目的「严禁倒卖」声明](https://github.com/HaydenXue/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.md)。

欢迎为项目添加 Star，或通过 [Issues](https://github.com/Pankiller1/Feather/issues) 提交问题和功能建议。
