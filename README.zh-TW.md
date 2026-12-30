<p align="center">
  <img src="design/feather-air/line/Feather.png" width="96" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center">給歌詞、黑膠和安靜聽歌的時間留了一大塊地方的桌面播放器。</p>

<p align="center"><a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 或更新版本 Apple Silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
</p>

Feather 是一款 macOS 和 Windows 上的音樂播放器，接的是酷狗音樂和網易雲音樂，本機音樂也能聽。技術棧是 Tauri + Vue，音訊部分用 Rust 寫，所以解碼、切歌過渡、輸出裝置切換這些都不經過瀏覽器。

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="「我懷念的」黑膠舞台">
</p>

## 下載

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg"><img src="https://img.shields.io/badge/下載-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="下載 macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe"><img src="https://img.shields.io/badge/下載-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="下載 Windows EXE"></a>
</p>

| 平台 | 安裝檔 | 安裝方式 |
| --- | --- | --- |
| macOS 12 或更新版本 · Apple Silicon | [DMG 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 開啟映像檔，把 Feather 拖進「應用程式」。應用程式是臨時簽章，沒做 Apple 公證。 |
| Windows x64 | [EXE 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 執行安裝檔按提示裝即可。安裝檔沒有數位簽章，Windows 可能提示發行者不明。 |

[1.2.4 版本說明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.4) · [所有版本](https://github.com/Pankiller1/Feather/releases)

## 為什麼會做這些功能

### 歌詞是主角

Feather 的沉浸舞台有八種版面，名字起得都比較私人：字字句句、為你寫詩、我懷念的、獨家記憶、詞不達意、浪漫血液、音你而在、雨一直下。你可以按自己的習慣重排順序，只把常用的留在快速選單裡。

「詞不達意」會把歌詞一個字一個字點亮；「我懷念的」配一張會轉的黑膠；「雨一直下」把歌詞放在雨夜街景裡，雨勢和字級都能調。歌詞有譯文或羅馬音時會一起顯示，詞軸偏了可以微調，顯示方式也有得選（逐字卡拉 OK 或經典逐行高亮）。

聽高興了想分享一句，舞台頂部的按鈕可以直接挑 1–4 句歌詞做成 1080P 海報。

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="「獨家記憶」封面長廊">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="「音你而在」K 歌">
</p>

### 能真的唱起來的「音你而在」

在「音你而在」裡點 K 歌，它會給你一份雙軌混音：人聲和伴奏各自一個滑桿，想保留一點人聲跟著唱、還是想純伴奏都可以。唱到熟的地方想對比一下原唱，按住 `V` 就行，放開回到你的混音。

有個細節比較費工夫：網易雲的有些歌只有逐行歌詞。這個舞台會拿歌名和歌手去酷狗找逐字時間軸，對得上就一起切過去唱；退出 K 歌時，再從剛才的位置接回網易雲的原曲。不需要登入酷狗。

### 兩個平台各管各的，互不打擾

酷狗和網易雲可以同時登入，側欄頂部一鍵切換，重新啟動後還是你上次選的那個。兩邊切過去再切回來，原來的佇列和播放進度還在。

網易雲這邊是掃碼登入（用網易雲音樂 App 掃），不用另外部署服務。能做的事包括：每日推薦、私人漫遊、推薦新歌、聽歌排行，搜歌和搜歌單，管理自己的歌單——新建、改名、加歌減歌、收藏別人的歌單，「我喜歡的音樂」也可以直接點愛心。音質可選標準、極高、無損和 Hi-Res，播放器上顯示的是實際拿到的音質。歌詞支援逐行（LRC）和逐字（YRC）。有一點我們刻意做得很固執：只播放目前帳號有完整播放權限的歌，遇到只能試聽或不能播的，不會偷偷給你換到別的平台。

酷狗帳號多了一些日常入口：每日精選、私人 FM、排行榜、新歌速遞、我的歌單。私人 FM 除了按口味推，還有「小眾挖掘」專門翻冷門私藏，和「高潮速覽」直接把你帶到副歌。登入酷狗後預設每天會試著領一次暢聽 VIP——這個權益以酷狗回傳為準，不想要的話可以在設定裡搜「自動領取酷狗 VIP」關掉。

首頁還有些不吵的小心思：「因為你喜歡」根據你最近反覆聽的歌推一些相近的，標題下面會寫明依據；「好久不見」每天從收藏裡翻出一首很久沒聽的歌，告訴你它離上次聽已經過了多少天。

### 不把整個螢幕佔滿，也是聽歌

不是每次聽歌都想開全螢幕。

標題列可以把主視窗換成 iPod 迷你播放器：拖動轉盤調音量，按兩下螢幕在封面和頻譜之間切，像素字型的歌名會慢慢滾。它還能置頂顯示，掛在別的視窗上面。

桌面懸浮歌詞是一塊獨立的置頂無邊框小窗，支援雙行（目前句 + 下一句或譯文）、四種配色、拖動定位，鎖定之後滑鼠直接穿透，不會擋住你點別的東西。macOS 上還可以只讓歌詞出現在選單列裡，安靜得多。關掉主視窗時，Feather 可以留在系統匣繼續放歌，右鍵系統匣圖示就能切歌或結束程式。

鍵盤也照顧到了：空白鍵播放/暫停、方向鍵快退快進、`⌘/Ctrl + K` 搜尋、`⌘/Ctrl + D` 開關懸浮歌詞、`⌘/Ctrl + L` 定位目前播放的歌。所有快速鍵都能在設定裡重新錄製。按兩下歌單裡的歌是替換整個佇列還是只插播這一首，同樣可以選。

### 耳朵聽到的部分

音訊鏈路是 Rust 寫的串流播放，FLAC、MP3、OGG 這些可以邊載入邊播，不用等整首下完。

切歌時最怕忽大忽小、或者硬生生截斷。響度均衡會自動平衡不同專輯之間的音量差，高阻抗耳機或偏輕的錄音還有輸出增益補償可用。過渡有幾種個性：「智慧節奏」順著曲尾平滑接下一首，「柔和混音」做雙軌淡入淡出，「無縫銜接」留給現場專輯和 DJ Set，也可以直接關掉。

等化器是十段的，帶 12 組預設，人聲、低音、古典、夜間之類的都現成。酷狗的多音軌歌曲音效可以在這裡直接切，空間音效除了市場裡那些，還支援匯入自己的 IR 檔做卷積混響。聽歌途中換耳機或音箱，不用重開播放，直接在播放列切輸出裝置。

### 歌單、下載、雲端硬碟和家裡的 NAS

智慧型歌單是用條件攢出來的，內建的幾個配方還挺像人：「遺忘的喜歡」撈 90 天沒聽的愛心，「深夜循環」挑晚上十點到凌晨五點的常聽，「那年今日」找去年這個月聽過的歌。這些配方都能改，也可以自己寫規則和排序。

歌單多起來以後，側欄的順序、置頂和隱藏都可以自己調；歌單可以按加入順序、曲名排序。離線快照會把歌單留在本機，沒網路時也能打開。

**下載管理**支援從歌單或目前佇列批次挑歌，FLAC 或 320k 自選，1–4 個並行，內嵌封面、雙語 `.LRC` 歌詞，按歌單建子資料夾，下不動的歌可以換源重下。**音樂雲盤**頁面可以把本機音訊上傳到酷狗雲盤，也能挑資料夾批次傳、做匹配上傳。

如果你在家裡有 NAS 或者幾台電腦：「區域網路接力」能發現和連接同一網路裡的其他裝置，看對方的佇列、遠端播放或暫停、切歌，也能把家裡的無損曲庫串流過來聽；「跨網 WebDAV 雲同步」用來在不同網路之間同步資料。擴充商店用的是 [MELUNE 目錄](https://github.com/HaydenXue/melune-plugins)，裡面的外掛不少也是圍繞歌單匯入、曲庫這些場景做的。想寫外掛的話可以看[外掛協定](docs/PLUGIN_SPEC.md)。

### Replay 檔案：聽你這一年是怎麼過來的

Feather 會在本機記聽歌統計，按月、季、年整理成 Replay。你可以拆開月報一頁頁看：這個月聽了多少天、哪首歌聽了最多遍、這個月從哪首歌開始——也可以只匯出一張海報留個紀念。統計和偏好設定能匯出成 JSON 備份，備份裡不含登入憑據。

有兩台電腦的人大概會喜歡這個：同一區域網路裡，兩台登入同一酷狗帳號的 Feather 可以用配對碼配對，把各自的 Replay 檔案合在一起，不用手工匯來匯去。

### AI 是選用的，預設關著

「偏好設定 → 智慧服務」裡可以接 [OpenCode Go](https://opencode.ai/docs/console/go/) 或任何相容 Chat Completions 的服務，填好 API Key 測一下就能用。用法大概是這麼幾種：

- 「一句話聽歌」：說人話就行，比如「從收藏裡挑 45 分鐘適合夜間開車的歌」，先看預覽再決定要不要建歌單；
- 整理收藏、從一段文字（比如聊天記錄裡抄來的歌名清單）裡還原出歌單；
- 舞台導演：給某首歌編一套燈光和舞台變化，按時間點試聽調整，編排存在本機、切歌時保留你選的舞台；
- 昨日回響和音樂雜誌：拿你的聽歌記錄問「我夜裡常聽誰？」，或者生成一期可以重讀的雜誌，封面能匯成 PNG。

AI 的金鑰和生成結果在本機加密保存。測試連線和主動生成會消耗服務額度、可能產生費用；服務商根據你用的功能會收到需求描述、候選曲目資訊或聽歌摘要。舞台導演預設只用曲目資訊和歌詞時間，歌詞正文要你單獨授權才會送出去。

### 本機音樂

把音訊檔直接拖進視窗就能播，支援的格式挺雜：FLAC、MP3、WAV、M4A、AAC、OGG、Opus、ALAC，以及 DSD 的 `.dsf`、`.dff`。掃描資料夾之後，可以按歌曲、收藏、專輯、歌手、資料夾幾種方式翻，封面會自動去補齊，也能按格式篩。專輯裡的曲目順序按碟號和音軌號排，不會亂。

### 外觀

淺色、深色、跟隨系統三種主題，強調色可以固定也可以跟著專輯封面變，頂緣還有一層隨專輯色變化的微氛圍光暈。介面字型除了系統預設，還給了蘋方、思源黑體、鴻蒙黑體和霞鶩文楷等預設選項（呼叫本機已裝的字型），用 `Ctrl/⌘` 加減號可以縮放整個介面。播放列的玻璃效果可以關掉、用柔和磨砂，或者開液態玻璃——折射效果做得比較足，覺得晃眼就換磨砂。

<details>
<summary>技術細節與隱私說明</summary>

**跟唱原理**　網易雲歌曲只有逐行歌詞時，「音你而在」用歌名和歌手在酷狗搜尋逐字歌詞並核對版本。開啟 K 歌後音源和歌詞一起切到酷狗，退出時從目前進度繼續播放網易雲原曲。

**AI 資料邊界**　AI 預設關閉。測試連線和生成請求由你主動觸發。根據所用功能，服務商會收到你的需求、候選曲目資訊、貼上的文字或聽歌摘要（每次最多 24 首）。舞台導演只有你單獨開啟後才傳送歌詞正文。

**內建依賴**　桌面端內建 [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) 作為網易雲介面層，網易雲登入資訊在本機單獨加密保存，不會跨平台複用。酷狗的登入狀態同樣保存在本機。Feather 是獨立的第三方用戶端，與酷狗和網易雲音樂均無隸屬關係。

**本機優先**　播放統計、歌單快取、設定和 AI 生成記錄都存在本機，按平台和帳號分開。Replay 的區域網路同步走兩台電腦之間的直連。

</details>

<details>
<summary>從原始碼建置</summary>

需要 Rust 穩定版、Node.js 22 或更新版本和 pnpm。macOS 要裝 Xcode 命令列工具，Windows 要裝 Visual Studio 的「使用 C++ 的桌面開發」工作負載和 WebView2 執行階段。`server` 是個子模組，複製時記得一起拉。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

結束開發模式後，在儲存庫根目錄執行對應平台的封裝命令。macOS 的映像檔驗證通過後，專案根目錄只保留最新的 `Feather.dmg`。

| 平台 | 建置指令 | 產物 |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

改完程式跑一遍檢查：

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## 來源與授權

Feather 是從 Hayden Xue 和貢獻者開發的 [彌音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 長出來的桌面分支，沿用 [GPL-3.0-only](LICENSE)。播放頁的液態玻璃、懸浮歌詞和音訊引擎裡有相當一部分來自原專案的底子，感謝原作者和所有[第三方套件的維護者](THIRD_PARTY_NOTICES.md)。

歌曲下載請遵守相應服務的使用條款，只保存自己有權保存的內容。另見[原專案的「嚴禁倒賣」聲明](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.zh-TW.md)。

用著順手的話，歡迎點個 Star，或者去 [Issues](https://github.com/Pankiller1/Feather/issues) 提問題和想法。
