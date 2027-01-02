<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="88" alt="Feather (黑黃)">
  <img src="src-tauri/icons/white-red-256.png" width="88" alt="Feather (白紅)">
</p>

<h1 align="center">Feather 羽·音</h1>

<p align="center"><strong>為聽歌而生的沉浸式開源音樂播放器</strong><br>支援 9 種歌詞與黑膠舞台、雙軌原版 K 歌、桌寵小羽、iPod 迷你窗與回響卡片</p>

<p align="center"><a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 或更新版本 Apple Silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
  <img src="https://img.shields.io/badge/Android-6%2B-26734D?style=flat-square&logo=android" alt="Android 6+">
</p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg"><img src="https://img.shields.io/badge/下載-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="下載 macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe"><img src="https://img.shields.io/badge/下載-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="下載 Windows EXE"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk"><img src="https://img.shields.io/badge/下載-Android%20APK-26734D?style=for-the-badge&logo=android" alt="下載 Android APK"></a>
</p>

<p align="center">
  <a href="#下載與安裝">安裝說明與校驗</a> ·
  <a href="https://github.com/Pankiller1/Feather/releases/tag/feather-v1.3.2">1.3.2 版本說明</a> ·
  <a href="https://github.com/Pankiller1/Feather/releases">所有版本</a>
</p>

<p align="center">
  <img src="docs/screenshots/feather/poem.jpg" width="100%" alt="「為你寫詩」沉浸歌詞舞台">
</p>

Feather 是一款跨平台開源音樂播放器。桌面版（macOS / Windows）採用 Tauri、Vue 與 Rust 原生音訊引擎，同時支援**酷狗音樂、網易雲音樂與本機曲庫**；Android 手機版支援酷狗音樂、連續 K 歌與區域網路同步聽歌記錄到電腦。

## 核心亮點

- **9 種沉浸舞台** — 涵蓋「為你寫詩」、可刷碟與撥動唱針的黑膠舞台、雨夜手寫歌詞、對唱分欄「消散對白」與 3D 封面畫廊；支援譯文、羅馬音、時間校正與 1080p 歌詞海報匯出。
- **雙軌原版 K 歌** — 獨立調節人聲與伴奏音量，按住即可聽原唱；網易雲逐行歌曲可自動匹配酷狗逐字歌詞與伴奏跟唱，Android 版支援連續 K 歌與選句循環練唱。
- **雙平台獨立並存** — 桌面版可同時登入酷狗與網易雲，切換平台時獨立保留各自佇列與進度；本機曲庫支援拖曳播放與資料夾掃描。
- **Rust 原生音訊引擎** — 串流解碼 FLAC / MP3 / OGG，內建響度平衡、輸出增益、智慧節奏/柔和/無縫過渡、10 段 EQ（12 組預設）、空間音效與 IR 卷積混響。
- **桌寵小羽 & iPod 迷你窗** — 小羽隨音樂節奏輕搖踩拍、切歌時「飛羽報幕」；桌面與 Android 均內建可轉盤操控的復古 iPod 播放器。
- **回響卡片（Echo Cards）** — 本機記錄聽歌資料，依月與年度生成可翻頁的聽歌日曆與特刊海報，支援區域網路合併電腦與手機的 Replay 檔案。

## 舞台與介面一覽

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/vinyl.jpg" alt="黑膠唱片舞台" width="100%"><br>
      <sub><b>黑膠舞台「我懷念的」</b>· 點選播停、外圈刷碟、拖曳唱針定位</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/ktv.jpg" alt="雙軌 K 歌舞台" width="100%"><br>
      <sub><b>雙軌 K 歌「音你而在」</b>· 人聲/伴奏獨立混音，按住 <code>V</code> 聽原唱</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/covers.jpg" alt="3D 封面畫廊" width="100%"><br>
      <sub><b>封面畫廊「獨家記憶」</b>· 專輯陳列與封面取色氛圍光</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/echo-calendar.jpg" alt="回響卡片聽歌日曆" width="100%"><br>
      <sub><b>回響卡片</b>· 依日回顧聽歌時間與年度代表曲目</sub>
    </td>
  </tr>
</table>

## 桌面版（macOS · Windows）

### 沉浸體驗與桌面伴侶
- **多形態沉浸舞台**：9 種舞台支援自訂排序與快速選單。「消散對白」可手動分配對唱角色並隨備份儲存；雨夜舞台依閱讀順序逐字手寫展開，窄視窗下純漢字可直排；獨唱舞台可調整燈光角度、長度與亮度。
- **桌寵小羽**：在「設定 → 個人化」開啟。隨節奏搖擺踩拍，切歌、收藏、拖曳進度皆有表情互動；開啟「飛羽報幕」可在切歌時用羽毛顯示歌名與歌手。支援按兩下播停、滾輪調音量、置頂、安靜模式、滑鼠穿透及全螢幕自動隱藏。
- **iPod 迷你窗 & 桌面歌詞**：標題列一鍵切換 iPod 迷你播放器（轉盤調音量、按兩下切封面/頻譜、像素字型捲動）。獨立無邊框桌面歌詞支援 4 種配色、雙行/譯文顯示與點選穿透；macOS 支援選單列歌詞，關閉主視窗可駐留系統匣。
- **個人化外觀**：黑黃 / 白紅雙應用程式圖示，淺色 / 深色 / 跟隨系統主題，專輯動態取色與頂端環境光；提供柔和磨砂、液態玻璃與無玻璃效果，內建多款中文字型預設與 `Ctrl/⌘ + / -` 介面縮放。

### 多源曲庫與音訊工作台
- **酷狗音樂**：每日精選、私人 FM（含「小眾挖掘」與「高潮速覽」）、排行榜、新歌速遞、歌單與「因為你喜歡」「好久不見」推薦；登入預設自動嘗試領取每日暢聽 VIP（可在設定關閉）。
- **網易雲音樂**：免登入瀏覽排行榜與分區新歌速遞；掃碼登入後支援每日推薦、私人漫遊、聽歌排行、紅心與歌單管理，支援標準至 Hi-Res 音質與逐字 YRC 歌詞。
- **音訊引擎與音效**：響度平衡、輸出增益補償、智慧節奏 / 柔和混音 / 無縫銜接過渡、10 段 EQ、酷狗多音軌音效、空間音效與自訂 IR 脈衝響應匯入；播放列直接切換音訊輸出裝置。

### 歌單、同步與可選 AI
- **智慧歌單與離線快照**：內建「遺忘的喜歡」「深夜循環」「那年今日」等可編輯規則；側邊欄支援排序、置頂與隱藏，歌單保留本機離線快照。
- **下載、雲端硬碟與互聯**：支援 FLAC / 320 kbps 批量下載（內嵌封面與雙語 `.LRC`）、酷狗雲端硬碟批量上傳、區域網路接力遙控與無損串流、WebDAV 跨網同步，以及[社群擴充外掛](https://github.com/HaydenXue/melune-plugins)（見[外掛協議](docs/PLUGIN_SPEC.md)）。
- **回響卡片與 Replay**：月報日曆、年度特刊、重聽/儲存歌單/匯出海報、JSON 本機備份（不含憑據）及區域網路雙電腦合併檔案。
- **AI 智慧服務（預設關閉）**：在「偏好設定 → 智慧服務」設定 [OpenCode Go](https://opencode.ai/docs/console/go/) 或相容 Chat Completions 的服務後，可使用**一句話聽歌**、**歌單整理與文字匯入**、**舞台導演**（依時間軸編排燈光舞台）與**昨日回響 / 音樂雜誌**。

### 常用快速鍵

| 預設快速鍵 | 操作 |
| --- | --- |
| `Space` | 播放 / 暫停 |
| `←` / `→` | 快退 / 快進 |
| `⌘/Ctrl + K` | 搜尋 |
| `⌘/Ctrl + D` | 開關桌面歌詞 |
| `⌘/Ctrl + L` | 定位目前曲目 |
| 按住 `V`（K 歌模式） | 暫時切換至原唱 |

> 設定中可自由重新綁定快速鍵，並選擇按兩下曲目時替換佇列或僅插播。

## Android 手機版

<p align="center">
  <img src="docs/screenshots/feather/player.jpg" width="34%" alt="Android 播放器">
  &nbsp;&nbsp;
  <img src="docs/screenshots/feather/queue.jpg" width="34%" alt="Android 播放佇列">
</p>

- **直覺手勢與沉浸歌詞**：封面左右滑切歌、下拉跟手收起、輕觸切歌詞；支援自訂控制項自動隱藏時間與播放亮屏，可單獨開啟鎖定畫面歌詞、ColorOS 流體雲歌詞並逐首校正詞軸。
- **連續 K 歌 & 選句循環練唱**：獨立調節人聲與伴奏音量、按住聽原唱，切歌自動沿用混音（無伴奏曲目自動保留原曲）；歌詞頁長按拖曳選取 1–4 句即可循環播放，配合 0.5× / 0.75× / 1× 倍速練唱。
- **復古 iPod 模式**：播放頁一鍵切換至 iPod 模式，轉盤操控播放並在封面與即時頻譜間切換。
- **順手的佇列與曲庫**：佇列支援依歌名/歌手/專輯搜尋、長按把手排序、查看剩餘時間與儲存為歌單；曲庫支援下拉重新整理、中英文首字母快速索引，播放頁可切音質、查看輸出裝置與調整裝置音量。
- **回響卡片與同步到電腦**：在「我的」翻閱每月更換插畫的回響卡片並匯出海報；與電腦登入同一酷狗帳號並在同區域網路掃碼配對後，手機聽歌記錄自動同步封存至電腦 Replay。

## 下載與安裝

| 平台 | 安裝檔（v1.3.2） | 安裝說明 |
| --- | --- | --- |
| macOS 12+ · Apple Silicon | [DMG](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 開啟映像檔拖入「應用程式」。採用臨時簽章，未經 Apple 公證。 |
| Windows x64 | [EXE](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 執行精靈安裝。安裝檔未簽章，Windows 可能提示不明發行者。 |
| Android 6.0+ | [APK](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | 直接開啟安裝。若與舊版簽章不同，請先備份資料再移除舊版。 |

桌面版可在「設定 → 關於 Feather」中查看版本資訊並點選「檢查更新」取得最新正式版。

<details>
<summary>技術細節與隱私說明</summary>

- **網易雲跟唱匹配**：當網易雲曲目僅提供逐行歌詞時，「音你而在」會依歌名與歌手在酷狗搜尋逐字歌詞並核對錄音版本。開啟 K 歌後音源與歌詞切換至酷狗（無需登入酷狗），退出時無縫回到網易雲原曲目前進度。
- **AI 資料範圍**：AI 服務預設關閉，僅在使用者主動觸發測試或產生內容時發送請求。依功能接收需求描述、候選曲目資訊、貼上文字或最多 24 首聽歌摘要；舞台導演預設僅傳送曲目資訊與歌詞時間戳記，傳送歌詞正文需另行授權。API Key 與產生結果皆在本機加密儲存。
- **內建介面與獨立性**：桌面版內建 [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) 作為網易雲介面層，酷狗與網易雲登入狀態各自在本機加密保存、互不共用。Feather 是獨立第三方開源用戶端，與酷狗音樂及網易雲音樂皆無隸屬關係。
- **本機優先**：播放統計、歌單快取、設定與 AI 記錄依平台與帳號分開儲存在本機；Replay 區域網路同步在裝置間直連完成。

</details>

<details>
<summary>從原始碼建置與測試</summary>

環境需求：Rust 穩定版、Node.js 22+、pnpm。macOS 需安裝 Xcode Command Line Tools；Windows 需安裝 Visual Studio「使用 C++ 的桌面開發」工作負載與 WebView2 執行階段。儲存庫包含 `server` 子模組，複製時請加上 `--recurse-submodules`：

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

封裝指令（DMG / APK 驗證通過後會移至專案根目錄，每種格式只保留最新一份）：

| 平台 | 建置指令 | 產物 |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather-<版本號>.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |
| Android ([JDK 21 · SDK 35 · NDK 27](CONTRIBUTING.md)) | `pnpm apk:debug` / `pnpm apk:release` | `Feather-<版本號>.apk` |

程式碼檢查與測試：

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## 致謝與授權

Feather 以 Hayden Xue 與貢獻者開發的 [彌音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 為基礎，沿用 [GPL-3.0-only](LICENSE) 開源授權，液態玻璃、浮動歌詞與音訊引擎皆建構於原專案之上。完整致謝見[第三方套件聲明](THIRD_PARTY_NOTICES.md)。

感謝 [Sonify](https://github.com/XiaoZhi0729/Sonify) 為 Android 播放介面、手勢互動與字母索引提供的設計參考；回響卡片翻頁與回落動效參考了 [SPW-Echo](https://github.com/GaBoron/SPW-Echo)（MIT 授權見[第三方聲明](THIRD_PARTY_NOTICES.md#spw-echo)）。

使用下載功能請遵守各平台服務條款，僅保存自己有權保存的內容，並請遵守[原專案的「嚴禁倒賣」聲明](https://github.com/HaydenXue/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.zh-TW.md)。

如果 Feather 讓你的聽歌體驗更愉悅，歡迎點一顆 Star，或透過 [Issues](https://github.com/Pankiller1/Feather/issues) 回報問題與想法。
