<p align="center">
  <img src="design/feather-air/line/Feather.png" width="88" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center"><a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong></p>

Feather 是一款為 macOS 和 Windows 設計的開源音樂播放器。點一下播放列的封面，讓黑膠隨歌聲轉動，或跟著逐字亮起的歌詞唱一首歌。

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="黑膠唱片與範例專輯 Afterlight">
</p>

## 下載 Feather

| 平台 | 安裝檔 | 安裝方式 |
| --- | --- | --- |
| macOS 12 或更新版本 · Apple Silicon | [DMG 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 開啟映像檔，將 Feather 拖入「應用程式」。應用程式採用臨時簽章，未經 Apple 公證。 |
| Windows x64 | [EXE 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | 按兩下安裝檔，依照指示完成安裝。安裝檔沒有數位簽章，Windows 可能會顯示發行者不明。 |

[1.2.4 版本說明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.4) · [所有版本](https://github.com/Pankiller1/Feather/releases)

## 主要功能

| 功能 | 可以做什麼 |
| --- | --- |
| **雙平台** | 在酷狗與網易雲音樂之間切換，聽每日推薦、收藏歌曲、管理歌單。兩個帳號可以同時登入。 |
| **酷狗暢聽 VIP** | 登入酷狗後，Feather 預設每天嘗試領取暢聽 VIP 並升級特權。實際權益以酷狗回覆為準。可在偏好設定中搜尋並關閉「自動領取酷狗 VIP」。 |
| **沉浸舞台** | 八種版面可自由排序，支援逐字歌詞和 K 歌。跟唱時可以分別調整人聲和伴奏。 |
| **桌面播放** | 用 iPod 迷你播放器切歌，或讓歌詞浮在其他視窗上方。播放列可選柔和磨砂或液態玻璃效果。 |
| **播放與音效** | 聽現場專輯時開啟無縫播放，混播時讓歌曲淡入淡出。支援響度均衡和十段等化器。 |
| **歌單整理** | 依收聽次數等條件自動建立歌單，也能用 AI 描述聽歌需求、整理收藏或從文字匯入歌單。 |
| **Replay 檔案** | 按月、季或年回顧常聽的歌手與歌曲，重聽整期歌單或匯出海報。 |
| **本機音樂** | 拖入音訊檔直接播放，或掃描資料夾，依歌手和專輯瀏覽。 |

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="專輯封面牆與同步歌詞">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="霓虹燈下的雙行跟唱歌詞">
</p>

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
