<p align="center">
  <img src="design/feather-air/line/Feather.png" width="96" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center">酷狗音樂與網易雲音樂的桌面播放器 · 逐字歌詞 · K 歌 · 智慧型歌單</p>

<p align="center"><a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 或更新版本 Apple Silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
</p>

Feather 是一款為 macOS 和 Windows 設計的開源音樂播放器。點一下播放列的封面，讓黑膠隨歌聲轉動，或跟著逐字亮起的歌詞唱一首歌。

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="「我懷念的」黑膠舞台與範例專輯 Afterlight">
</p>

## 下載

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg"><img src="https://img.shields.io/badge/下載-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="下載 macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe"><img src="https://img.shields.io/badge/下載-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="下載 Windows EXE"></a>
</p>

| 平台 | 安裝檔 | 安裝方式 |
| --- | --- | --- |
| macOS 12 或更新版本 · Apple Silicon | [DMG 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 開啟映像檔，將 Feather 拖入「應用程式」。應用程式採用臨時簽章，未經 Apple 公證。 |
| Windows x64 | [EXE 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 按兩下安裝檔，依照指示完成安裝。安裝檔沒有數位簽章，Windows 可能會顯示發行者不明。 |

[1.2.4 版本說明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.4) · [所有版本](https://github.com/Pankiller1/Feather/releases)

## 介面

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="「獨家記憶」封面長廊與同步歌詞">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="「音你而在」霓虹燈下的雙行跟唱歌詞">
</p>

<p align="center"><sub>左：「獨家記憶」封面長廊　·　右：「音你而在」K 歌</sub></p>

## 主要功能

### 兩個平台，一個播放器

- 在側邊欄頂端切換酷狗音樂與網易雲音樂，兩個帳號可以同時登入，重新啟動後會記住上次的選擇。
- 網易雲支援掃碼登入、推薦與電台、聽歌排行、歌單管理，以及標準、極高、無損和 Hi-Res 音質。
- 登入酷狗後，Feather 預設每天嘗試領取暢聽 VIP 並升級特權。實際權益以酷狗回覆為準，可在偏好設定中搜尋「自動領取酷狗 VIP」關閉。

### 沉浸舞台與 K 歌

- 八種舞台可自由排序：字字句句、為你寫詩、我懷念的、獨家記憶、詞不達意、浪漫血液、音你而在、雨一直下。
- 歌詞逐字亮起，支援譯文和羅馬音；歌詞外觀、字級和時間偏移都可以調整。
- 在「音你而在」開啟 K 歌，可以分別調整人聲和伴奏，按住 `V` 暫時聽原唱。

### 桌面播放

- iPod 迷你播放器：沿轉盤拖曳調整音量，按兩下螢幕可在封面與頻譜間切換。
- 桌面懸浮歌詞可固定在其他視窗上方，macOS 也支援選單列即時歌詞。
- 關閉視窗後可在系統匣繼續播放；播放列可選柔和磨砂或液態玻璃效果。

### 播放與音效

- 歌曲過渡提供智慧節奏、柔和混音、無縫銜接和關閉四種模式，適合現場專輯和混播。
- 支援響度均衡、十段等化器和 12 組預設。

### 智慧型歌單與 AI

- 依收聽次數、收藏狀態、夜間播放、去年同月等條件自動產生歌單，也可以自訂規則和排序。
- 選用的 AI 功能：一句話聽歌、整理收藏、從文字匯入歌單、舞台導演、昨日回響和音樂雜誌。

### Replay 檔案

- 按月、季或年回顧常聽的歌手與歌曲，重聽整期歌單或匯出海報。
- 同一區域網路的兩台電腦可以用配對碼同步 Replay 檔案。

### 本機音樂與擴充

- 拖入音訊檔直接播放，或掃描資料夾，依歌手和專輯瀏覽。
- 擴充商店使用 [MELUNE 目錄](https://github.com/HaydenXue/melune-plugins)，安裝前可以確認來源與權限。

## 三步上手

1. 安裝並開啟 Feather。
2. 在側邊欄頂端選擇酷狗音樂或網易雲音樂，掃碼登入。
3. 播放一首歌，點一下底部播放列的封面進入沉浸舞台。

<details>
<summary>跟唱、AI 與線上服務</summary>

**跟唱**　在沉浸舞台選擇「音你而在」，播放支援的歌曲後點選「K 歌」。按住 `V` 暫時聽原唱，放開就能恢復先前的混音。

網易雲歌曲只有逐行歌詞時，這個舞台會用歌名和歌手在酷狗尋找逐字歌詞。開啟 K 歌後，音源和歌詞一起切換到酷狗，退出後從目前進度繼續播放網易雲原曲。無需登入酷狗。

**AI 歌單**　在「偏好設定 → 智慧服務」設定 [OpenCode Go](https://opencode.ai/docs/console/go/) 或相容於 Chat Completions 的服務。試試在「一句話聽歌」裡輸入「從收藏裡挑 45 分鐘適合夜間開車的歌」，預覽後再調整。

AI 預設關閉，金鑰會加密儲存在本機。測試和生成可能產生費用。依照使用的功能，服務商會收到你的需求、候選曲目資訊、貼上的文字或聽歌摘要。舞台導演只有在你另外開啟後才會傳送歌詞全文。

桌面端內建 [ncm-api-rs](https://github.com/linyisu/ncm-api-rs)，無需另外部署服務。Feather 是獨立的第三方用戶端，與酷狗和網易雲音樂均無隸屬關係。

擴充商店使用 [MELUNE 目錄](https://github.com/HaydenXue/melune-plugins)。安裝前請確認來源與權限。開發者可查閱[外掛協定](docs/PLUGIN_SPEC.md)。

</details>

<details>
<summary>使用須知</summary>

- 安裝檔未經 Apple 公證或數位簽章，首次執行時系統可能會提示發行者不明。
- 網易雲只播放目前帳號有完整播放權限的曲目，遇到只能試聽或無法播放的歌曲時不會自動換源。
- 請遵守音樂服務的使用條款，僅下載已獲授權的歌曲。

</details>

<details>
<summary>從原始碼建置</summary>

安裝 Rust 穩定版、Node.js 22 或更新版本和 pnpm。macOS 需要 Xcode 命令列工具，Windows 需要 Visual Studio 的「使用 C++ 的桌面開發」工作負載和 WebView2 執行階段。複製儲存庫時，請一併取得 `server` 子模組。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

結束開發模式後，在專案根目錄執行對應平台的指令。macOS 映像檔驗證通過後，專案根目錄只保留最新的 `Feather.dmg`。

| 平台 | 建置指令 | 產物 |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

### 執行測試

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## 來源與授權

Feather 基於 Hayden Xue 與貢獻者開發的 [彌音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5，沿用 [GPL-3.0-only](LICENSE)。感謝原專案及[第三方套件的維護者](THIRD_PARTY_NOTICES.md)。

請遵守音樂服務的使用條款，僅下載已獲授權的歌曲。另見[原專案的「嚴禁倒賣」聲明](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.zh-TW.md)。

如果 Feather 對你有幫助，歡迎幫儲存庫點一個 Star。
