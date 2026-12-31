<p align="center">
  <img src="design/feather-air/line/Feather.png" width="96" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center">支援沉浸式歌詞、黑膠唱片與雙軌 K 歌的桌面音樂播放器</p>

<p align="center"><a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 或更新版本 Apple Silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
</p>

Feather 是一款適用於 macOS 和 Windows 的開源音樂播放器，支援酷狗音樂、網易雲音樂和本機曲庫。介面以 Tauri 和 Vue 建置，音訊解碼、曲目銜接和輸出裝置切換由 Rust 原生音訊引擎處理。

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="「我懷念的」黑膠舞台">
</p>

## 下載

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.7/Feather_1.2.7_aarch64.dmg"><img src="https://img.shields.io/badge/下載-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="下載 macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.7/Feather_1.2.7_x64-setup.exe"><img src="https://img.shields.io/badge/下載-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="下載 Windows EXE"></a>
</p>

| 平台 | 安裝檔 | 安裝方式 |
| --- | --- | --- |
| macOS 12 或更新版本 · Apple Silicon | [DMG 1.2.7](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.7/Feather_1.2.7_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.7/SHA256SUMS.txt) | 開啟映像檔，將 Feather 拖入「應用程式」。應用程式採用臨時簽章，未經 Apple 公證。 |
| Windows x64 | [EXE 1.2.7](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.7/Feather_1.2.7_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.7/SHA256SUMS.txt) | 執行安裝檔並依照指示完成安裝。安裝檔未簽章，Windows 可能提示發行者不明。 |

[1.2.7 版本說明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.7) · [所有版本](https://github.com/Pankiller1/Feather/releases)

在「設定 → 關於 Feather」中可查看並複製版本資訊。點選「檢查更新」可查詢適用於目前系統與架構的正式版，並前往 GitHub Releases 下載安裝檔。

## 主要功能

### 沉浸舞台與歌詞

點選播放列的封面可進入沉浸舞台。八種舞台支援自訂排序，常用版面可加入快速選單。

在黑膠舞台中，點選唱片中央可播放或暫停，拖曳外圈可刷碟。拖曳唱針可調整播放進度，將唱針移回支架即可暫停。

雨夜場景中的手寫歌詞依閱讀順序逐字展開，長句自動換行。窄長視窗中的純漢字歌詞可直排。

歌詞支援譯文、羅馬音、時間偏移校正，以及逐字卡拉 OK 和經典逐行醒目顯示。透過舞台頂端的分享按鈕，可選擇 1–4 句歌詞生成 1080p 海報。

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="「獨家記憶」封面長廊">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="「音你而在」K 歌">
</p>

### 雙軌 K 歌

在「音你而在」中開啟 **K 歌** 後，可分別調節人聲和伴奏音量，或將人聲音量調至零以使用純伴奏。按住 `V` 可臨時切換至原唱，鬆開後恢復目前混音。

對於僅提供逐行歌詞的網易雲歌曲，Feather 會按歌名和歌手在酷狗檢索逐字歌詞並核對錄音版本。匹配成功後，開啟 K 歌可同時切換至酷狗音源與歌詞，無需登入酷狗。退出時，網易雲原曲從目前進度繼續播放。

### 音樂平台與帳號

酷狗音樂與網易雲音樂支援同時登入。透過側邊欄頂端切換平台時，各平台獨立保留播放佇列和進度。應用重啟後恢復上次選擇的平台。

**本機音樂**　拖入音訊檔直接播放，或掃描資料夾，依歌手和專輯瀏覽曲庫。

**網易雲音樂**　無需登入即可瀏覽「排行榜」和「新歌速遞」。依名稱尋找榜單，預覽熱門榜單的前三首歌，或直接播放整份榜單。新歌可依華語、歐美、韓國和日本分區瀏覽，再依歌名、歌手或專輯篩選。

用網易雲音樂 App 掃碼登入後，可以收聽每日推薦和私人漫遊、查看個人聽歌排行、管理喜歡的歌曲和歌單。若側邊欄沒有「排行榜」，請展開側邊欄，在「探索」旁的選單勾選「顯示排行榜」。

音質選項包括標準、極高、無損和 Hi-Res，播放列顯示實際音質。歌詞支援逐行 LRC 和逐字 YRC。常規播放僅限目前帳號具有完整播放權限的歌曲。遇到僅可試聽或不可用的曲目時，播放器不會自動切換平台。

**酷狗音樂** 提供每日精選、私人 FM、排行榜、新歌速遞和我的歌單。私人 FM 除個性化推薦外，還提供「小眾挖掘」和「高潮速覽」，分別用於發現冷門曲目和試聽副歌。登入後預設每日嘗試領取暢聽 VIP，實際權益以酷狗返回結果為準。可在設定中搜索並關閉「自動領取酷狗 VIP」。

首頁的「因為你喜歡」根據近期反覆播放的歌曲推薦相關曲目，並顯示推薦依據。「好久不見」每天從收藏中選取一首久未播放的歌曲，顯示距上次播放的天數。

### 桌寵小羽

在「設定 → 個人化」中開啟「在桌面顯示小羽」。小羽會隨慢歌輕搖、隨快歌踩拍，並在切換歌曲、收藏歌曲或拖曳進度列時呈現不同的表情和動作。

按兩下小羽可播放或暫停，捲動滑鼠滾輪可調整音量，長按拖曳可移動位置。設定中可調整大小、置頂、開啟安靜模式或滑鼠穿透，也可設定在全螢幕或沉浸舞台中自動隱藏。

### 迷你播放器、桌面歌詞與快速鍵

透過標題列可切換至 iPod 迷你播放器。拖曳轉盤調節音量，按兩下螢幕切換專輯封面與頻譜。迷你播放器支援視窗置頂和像素字型長歌名捲動顯示。

桌面歌詞使用獨立的無邊框置頂視窗，支援四種配色和拖曳定位。第二行可顯示下一句或譯文，鎖定後滑鼠點選可穿透視窗。macOS 還支援在選單列顯示歌詞。關閉主視窗後，可選擇在系統匣繼續播放，透過系統匣右鍵選單切歌或退出。

| 預設快速鍵 | 操作 |
| --- | --- |
| 空格 | 播放或暫停 |
| 左右方向鍵 | 快退或快進 |
| `⌘/Ctrl + K` | 搜索 |
| `⌘/Ctrl + D` | 開關桌面歌詞 |
| `⌘/Ctrl + L` | 定位目前曲目 |

設定中可重新綁定快速鍵，並指定按兩下歌單曲目時替換播放佇列或僅插播所選歌曲。

### 音訊引擎與音效

Rust 音訊引擎支援 FLAC、MP3 和 OGG 等格式的串流播放。響度平衡可減小不同專輯之間的音量差異，輸出增益補償適用於高阻抗耳機或音量偏低的錄音。

曲目過渡支援「智慧節奏」「柔和混音」和「無縫銜接」，也可關閉過渡效果。「智慧節奏」根據曲尾調整銜接，「柔和混音」採用雙軌淡入淡出，「無縫銜接」適用於現場專輯和 DJ Set。

十段等化器提供人聲、低音、古典、夜間等 12 組預設。支援切換酷狗多音軌歌曲音效、使用音效市場提供的空間音效，以及匯入脈衝響應（IR）檔案進行卷積混響。播放期間可直接在播放列切換耳機或喇叭。

### 歌單、下載與網路存儲

**智慧型播放列表** 根據篩選條件和排序規則自動生成。可編輯預設或自訂規則。例如，「遺忘的喜歡」收錄 90 天未播放的紅心歌曲，「深夜循環」彙整 22:00 至次日 05:00 的常聽曲目，「那年今日」收錄去年同月播放過的歌曲。

側邊欄項目支援排序、置頂和隱藏。歌單可按添加順序或曲名排序，離線快照可在斷網時保留歌單內容供瀏覽。

- **下載管理** 支援從歌單或佇列批量選擇歌曲，提供 FLAC 和 320 kbps 選項，可設定 1–4 個並行任務。支援內嵌封面、雙語 `.LRC` 歌詞、按歌單建立子資料夾及切換來源重試。
- **音樂雲端硬碟** 支援上傳本機音訊至酷狗雲端硬碟，可按資料夾批量上傳或匹配已有曲目。
- **區域網路接力** 可發現並連線同一網路中的裝置，查看遠端佇列、控制播放和切歌，並串流播放無損曲庫。不同網路間的資料同步可使用 WebDAV。
- **擴充商店** 使用 [社群外掛目錄](https://github.com/HaydenXue/melune-plugins)，提供歌單匯入、曲庫管理等擴充。開發說明見[外掛協議](docs/PLUGIN_SPEC.md)。

### Replay 聽歌檔案

Feather 在本機記錄播放統計，按月、季度和年度生成 Replay 報告。月報包含收聽天數、播放次數最多的歌曲和當月首播曲目等資訊，支援匯出海報。播放統計和偏好設定可備份為 JSON 檔案，備份不包含登入憑據。

同一區域網路內登入同一酷狗帳號的兩台電腦，可透過配對碼建立連線並合併 Replay 檔案。

### AI 功能與資料使用

AI 功能預設關閉。在 **偏好設定 → 智慧服務** 中選擇 [OpenCode Go](https://opencode.ai/docs/console/go/) 或兼容 Chat Completions 的服務，填寫 API Key 並測試連線。

- **一句話聽歌** 根據自然語言描述篩選曲目。例如，輸入「從收藏里挑 45 分鐘適合夜間開車的歌」，預覽後再儲存歌單。
- **歌單整理與文字匯入** 支援分類整理收藏，或從貼上的歌名清單中匹配曲目並生成歌單。
- **舞台導演** 按歌曲編排燈光和舞台變化，支援按時間點預覽和調整。編排儲存在本機，切歌時保留所選舞台。
- **昨日回響與音樂雜誌** 支援查詢夜間常聽歌手等播放統計，或生成聽歌雜誌並將封面匯出為 PNG。

金鑰和生成結果在本機加密儲存。測試連線和生成內容可能消耗服務額度或產生費用。各功能傳送的資料範圍見下方隱私說明。

### 介面外觀

應用程式圖示提供黑黃和白紅兩種配色。提供淺色、深色和跟隨系統三種主題。強調色可固定或從專輯封面提取，視窗頂端的環境光隨專輯配色變化。播放列可選擇柔和磨砂、液態玻璃或關閉玻璃效果。

字型選項包括系統預設字型及本機已安裝的蘋方、思源黑體、鴻蒙黑體和霞鶩文楷等字型。按住 `Ctrl/⌘` 並使用加號或減號可縮放介面。

<details>
<summary>技術細節與隱私說明</summary>

**跟唱原理**　網易雲歌曲只有逐行歌詞時，「音你而在」用歌名和歌手在酷狗搜尋逐字歌詞並核對版本。開啟 K 歌後音源和歌詞同步切換至酷狗，退出時從目前進度繼續播放網易雲原曲。

**AI 資料範圍**　測試連線和產生內容由使用者主動觸發。服務商依功能接收需求描述、候選曲目資訊、貼上的文字或聽歌摘要（每次最多 24 首）。舞台導演預設僅使用曲目資訊和歌詞時間，傳送歌詞正文需另行授權。

**內建依賴**　桌面端內建 [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) 作為網易雲介面層，網易雲登入資訊在本機單獨加密保存，不會跨平台複用。酷狗的登入狀態同樣保存在本機。Feather 是獨立的第三方用戶端，與酷狗和網易雲音樂均無隸屬關係。

**本機優先**　播放統計、歌單快取、設定和 AI 生成記錄依平台和帳號分別儲存在本機。Replay 透過區域網路在兩台電腦之間直接同步。

</details>

<details>
<summary>從原始碼建置</summary>

建置環境需要 Rust 穩定版、Node.js 22 或更新版本及 pnpm。macOS 需安裝 Xcode 命令列工具，Windows 需安裝 Visual Studio 的「使用 C++ 的桌面開發」工作負載和 WebView2 執行階段。複製儲存庫時需包含 `server` 子模組。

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

程式碼檢查與測試

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## 來源與授權

Feather 以 Hayden Xue 和貢獻者開發的 [彌音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 為基礎，沿用 [GPL-3.0-only](LICENSE) 授權。液態玻璃、浮動歌詞和音訊引擎均源自原專案。感謝原作者與[第三方套件的維護者](THIRD_PARTY_NOTICES.md)。

歌曲下載請遵守相應服務的使用條款，只保存自己有權保存的內容。另見[原專案的「嚴禁倒賣」聲明](https://github.com/HaydenXue/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.zh-TW.md)。

歡迎為專案加上 Star，或透過 [Issues](https://github.com/Pankiller1/Feather/issues) 回報問題及提出功能建議。
