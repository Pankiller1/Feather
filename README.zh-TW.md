<p align="center">
  <img src="design/feather-air/line/Feather.png" width="120" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center"><a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <strong>繁體中文</strong></p>

Feather 是一款為 macOS 設計的開源音樂播放器。從本機資料夾選一首歌，點一下播放列的封面，就能讓歌詞、黑膠唱片或專輯封面佔滿整個視窗。

**1.0.0** 已在 Apple Silicon Mac 上完成建置與啟動驗證。最低系統版本設為 macOS 12，其他平台尚未驗證。

## 主要功能

| 功能 | 可以做什麼 |
| --- | --- |
| **本機音樂庫** | 拖入 FLAC、MP3、WAV 等音訊檔案即可播放。掃描資料夾後，Feather 會讀取內嵌封面與標籤，方便你依專輯、歌手或資料夾瀏覽。 |
| **探索音樂** | 從每日精選、私人 FM、排行榜和新歌速遞找歌，也可以搜尋歌曲、歌手、專輯與歌單。 |
| **播放佇列** | 在待播清單裡搜尋、定位目前歌曲，或拖曳曲目調整順序。迷你播放器也能暫停、切歌和查看佇列。 |
| **曲目銜接與定時** | 聽現場專輯時可選無縫播放，混播歌單時可選淡入淡出。支援 0.75× 到 2× 五段速度，可在本曲結束或 15、30、60 分鐘後停止播放。 |
| **聲音調整** | 用十段等化器調整低音、人聲與高頻。開啟響度平衡，減少不同專輯間的音量落差，也可以匯入本機脈衝響應檔案來模擬不同空間的聽感。 |
| **沉浸舞台** | 在六種版面之間切換，選擇逐行或逐字標示。歌詞跟不上音樂時，可以手動調整時間偏移。 |
| **桌面歌詞** | 拖曳浮動歌詞到合適的位置，鎖定後滑鼠可穿透歌詞視窗。第二行可顯示下一句，有譯文時也能對照閱讀。 |
| **Replay 月報** | 查看聽歌日曆、總時長、常聽時段、單曲和歌手排行。開啟區域網路同步後，登入同一帳號的電腦可以同步 Replay 檔案。 |

## 從一首歌開始

1. 在側邊欄開啟 **本機音樂 → 新增掃描目錄**，選擇存放音樂的資料夾。
2. 播放一首歌，點選底部播放列的專輯封面，進入沉浸舞台。
3. 想邊聽邊讀歌詞，可以試試「雙欄沉浸」「柔光詩篇」或「獨角戲」。想看唱片和封面，可以切換到「黑膠舞台」或「封面長廊」。「粉墨登場」則讓歌詞隨著筆畫逐漸浮現。

在 Feather 中按 `⌘ D` 開啟桌面歌詞，切換到其他視窗後也能跟著唱。按 `⌘ K` 搜尋，按空白鍵暫停或繼續播放。想回顧這個月常聽的歌，可以打開側邊欄的 **Replay 檔案**。

## 擴充與線上服務

登入酷狗帳號後可以存取雲端歌單和私人音樂雲端硬碟。Feather 是獨立的第三方用戶端，與酷狗官方無隸屬關係。

**擴充外掛 → 桌面擴充商店** 使用 [MELUNE 的桌面目錄](https://github.com/HaydenXue/melune-plugins)，可用外掛會隨上游更新。Feather 1.0.0 依據 MELUNE 2.8.5 的介面版本判斷外掛相容性。匯入本機外掛前，請確認來源與權限。開發者可查閱[外掛協定](docs/PLUGIN_SPEC.md)。

## 在 macOS 上建置

請先安裝 Xcode 命令列工具、Rust 穩定版、Node.js 22 或更新版本及 pnpm。複製儲存庫時，請一併取得 `server` 子模組。

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

結束開發模式後，在專案根目錄產生應用程式與安裝映像檔。

```sh
npx @tauri-apps/cli@2 build --bundles app,dmg --ci
```

建置結果位於 `src-tauri/target/release/bundle/` 下的 `macos/Feather.app` 和 `dmg/`。預設使用本機臨時簽章，未經 Apple 公證。

### 執行測試

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 來源與授權

Feather 基於 Hayden Xue 與貢獻者開發的 [彌音 · MELUNE](https://github.com/HaydenXue/puretone) 2.8.5，沿用 [GPL-3.0-only](LICENSE)。感謝原專案及[第三方套件的維護者](THIRD_PARTY_NOTICES.md)。

請遵守音樂服務的使用條款，僅下載已獲授權的歌曲。另見[原專案的「嚴禁倒賣」聲明](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.zh-TW.md)。
