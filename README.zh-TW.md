<p align="center">
  <img src="design/feather-air/line/Feather.png" width="120" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center"><a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong></p>

Feather 是一款為 macOS 和 Windows 設計的開源音樂播放器。從本機資料夾選一首歌，點一下播放列的封面，就能讓歌詞、黑膠唱片或專輯封面佔滿整個視窗。

## 下載 Feather 1.0.2

| 平台 | 安裝檔 | 安裝方式 |
| --- | --- | --- |
| macOS 12 或更新版本 · Apple Silicon | [下載 DMG](https://github.com/Pankiller1/Feather/releases/download/feather-v1.0.2/Feather_1.0.2_aarch64.dmg) | 開啟映像檔，將 Feather 拖入「應用程式」。應用程式採用臨時簽章，未經 Apple 公證。 |
| Windows x64 | [下載 EXE](https://github.com/Pankiller1/Feather/releases/download/feather-v1.0.2/Feather_1.0.2_x64-setup.exe) | 按兩下安裝檔，依照指示完成安裝。安裝檔沒有數位簽章，Windows 可能會顯示發行者不明。 |

[版本說明](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.0.2) · [最新版本](https://github.com/Pankiller1/Feather/releases/latest)

## 主要功能

| 功能 | 可以做什麼 |
| --- | --- |
| **本機音樂庫** | 拖入 FLAC、MP3、WAV 等音訊檔案即可播放。掃描資料夾後，Feather 會讀取內嵌封面與標籤，方便你依專輯、歌手或資料夾瀏覽。 |
| **探索音樂** | 從每日精選、私人 FM、排行榜和新歌速遞找歌，也可以搜尋歌曲、歌手、專輯與歌單。 |
| **首頁推薦** | 登入後，「因為你喜歡」會根據近 7 天反覆聽過的歌或收藏推薦相關歌曲。想重溫舊愛，可以在「好久不見」裡點選「再聽一次」，重聽至少 90 天沒聽的收藏。 |
| **播放佇列** | 主視窗與迷你播放器依播放順序顯示佇列和剩餘時間。可插播、拖曳排序、復原移除，或清空待播讓目前歌曲播完再停。隨機播放時按上一首會回到剛聽過的歌。 |
| **智慧型播放列表** | 開啟「最近上癮」聽近七天常聽的歌，或依歌手、喜愛、收聽次數等條件自訂規則。從佇列與 Replay 儲存的播放列表保留原順序，和自訂規則一起依帳號儲存在這台電腦上。 |
| **介面偏好** | 在外觀設定調整歌曲列表密度，隱藏、置頂或移動側邊欄項目。也可搜尋設定項，直接跳到對應選項。 |
| **曲目銜接與定時** | 聽現場專輯時可選無縫播放，混播歌單時可選淡入淡出。支援 0.75× 到 2× 五段速度，可在本曲結束或 15、30、60 分鐘後停止播放。 |
| **聲音調整** | 用十段等化器調整低音、人聲與高頻。開啟響度平衡，減少不同專輯間的音量落差，也可以匯入本機脈衝響應檔案來模擬不同空間的聽感。 |
| **沉浸舞台** | 七種版面支援逐行或逐字標示和時間偏移。「柔光詩篇」預設採用行楷與英文斜體，極簡羽毛筆跟隨逐字歌詞。點選 **Aa** 可切回「經典柔光」。 |
| **音你而在** | 跟唱時，兩行歌詞在畫面下方左右錯開，唱過的字隨進度變色。前奏或較長的間奏結束前 3 秒，三個圓點每秒熄滅一個，提醒你何時開唱。 |
| **桌面歌詞** | 拖曳浮動歌詞到合適的位置，鎖定後滑鼠可穿透歌詞視窗。第二行可顯示下一句，有譯文時也能對照閱讀。 |
| **Replay 檔案** | 依月份、季度或年度查看聆聽時長、常聽時段、歌曲與歌手排行，播放整期歌曲或匯出海報。新紀錄聽滿 30 秒或半首歌即計一次，取較短者。可選擇透過區域網路在同一帳號的電腦間同步統計檔案。 |

## 從一首歌開始

1. 在側邊欄開啟 **本機音樂 → 新增掃描目錄**，選擇存放音樂的資料夾。
2. 播放一首歌，點選底部播放列的專輯封面，進入沉浸舞台。
3. 想跟著唱，可以從舞台頂端的模式選單選擇 **音你而在**（原名 KTV）。Flow 以專輯封面的配色產生緩慢流動的漸層背景，畫面上方的 Feather 霓虹燈牌帶有呼吸效果。

「雙欄沉浸」和「柔光詩篇」適合邊聽邊讀歌詞。「獨角戲」會隨演唱進度逐字點亮歌詞，近、遠兩層倒影依序跟上，唱過的字會保持明亮，直到整句淡出。沒有逐字時間時，歌詞會整句顯示。「粉墨登場」讓整句歌詞與可選的譯文一起亮相，每句搭配一塊單色噴漆塗鴉。想看唱片和封面，可以切換到「黑膠舞台」或「封面長廊」。

在 Feather 中按 `⌘ D`（Windows 用 `Ctrl+D`）開關桌面歌詞，按 `⌘ K`（Windows 用 `Ctrl+K`）搜尋，按空白鍵暫停或繼續播放。想回顧這個月常聽的歌，可以打開側邊欄的 **Replay 檔案**。

## 擴充與線上服務

登入酷狗帳號後可以存取雲端歌單和私人音樂雲端硬碟。Feather 是獨立的第三方用戶端，與酷狗官方無隸屬關係。

**擴充外掛 → 桌面擴充商店** 使用 [MELUNE 的桌面目錄](https://github.com/HaydenXue/melune-plugins)，可用外掛會隨上游更新。Feather 1.0.2 依據 MELUNE 2.8.5 的介面版本判斷外掛相容性。匯入本機外掛前，請確認來源與權限。開發者可查閱[外掛協定](docs/PLUGIN_SPEC.md)。

## 從原始碼建置

安裝 Rust 穩定版、Node.js 22 或更新版本和 pnpm。macOS 需要 Xcode 命令列工具，Windows 需要 Visual Studio 的「使用 C++ 的桌面開發」工作負載和 WebView2 執行階段。複製儲存庫時，請一併取得 `server` 子模組。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

結束開發模式後，在專案根目錄執行對應平台的指令。建置結果位於 `src-tauri/target/release/bundle/`。

| 平台 | 建置指令 | 產物 |
| --- | --- | --- |
| macOS | `npx @tauri-apps/cli@2 build --bundles app,dmg --ci` | `macos/Feather.app`, `dmg/*.dmg` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `nsis/*-setup.exe` |

### 執行測試

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 來源與授權

Feather 基於 Hayden Xue 與貢獻者開發的 [彌音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5，沿用 [GPL-3.0-only](LICENSE)。感謝原專案及[第三方套件的維護者](THIRD_PARTY_NOTICES.md)。

請遵守音樂服務的使用條款，僅下載已獲授權的歌曲。另見[原專案的「嚴禁倒賣」聲明](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.zh-TW.md)。
