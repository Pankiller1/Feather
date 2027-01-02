<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="96" alt="Feather (black and yellow)">
  <img src="src-tauri/icons/white-red-256.png" width="96" alt="Feather (white and red)">
</p>

<h1 align="center">Feather 羽·音</h1>

<p align="center">Music player with immersive lyrics, vinyl visualization and dual-track karaoke</p>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 or later on Apple silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
  <img src="https://img.shields.io/badge/Android-6%2B-26734D?style=flat-square&logo=android" alt="Android 6+">
</p>

Feather is an open-source music player. The macOS and Windows apps use Tauri, Vue and a native Rust audio engine to play music from KuGou, NetEase Cloud Music and local libraries. On Android, listen to KuGou and send your listening history to your computer.

<p align="center">
  <img src="docs/screenshots/feather/poem.jpg" width="100%" alt="Soft Glow · immersive lyrics">
</p>

## Download

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg"><img src="https://img.shields.io/badge/Download-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="Download the macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe"><img src="https://img.shields.io/badge/Download-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="Download the Windows EXE"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk"><img src="https://img.shields.io/badge/Download-Android%20APK-26734D?style=for-the-badge&logo=android" alt="Download Android APK"></a>
</p>

| Platform | Installer | How to install |
| --- | --- | --- |
| macOS 12 or later · Apple silicon | [DMG 1.3.2](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | Open the disk image and drag Feather to Applications. The app uses an ad hoc signature and has not been notarized by Apple. |
| Windows x64 | [EXE 1.3.2](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | Run the installer and follow the prompts. The installer is unsigned, so Windows may list the publisher as unknown. |
| Android 6.0+ | [APK 1.3.2](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | Open the APK and follow the prompts. If an older build has a different signature, back up your data before uninstalling it. |

[1.3.2 release notes](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.3.2) · [All releases](https://github.com/Pankiller1/Feather/releases)

On desktop, open **Settings → About Feather** to view or copy version details. Select **Check for Updates** to find a stable release for your operating system and processor, then download the installer from GitHub Releases.

## Android

<p align="center">
  <img src="docs/screenshots/feather/player.jpg" width="36%" alt="Android player">
  <img src="docs/screenshots/feather/queue.jpg" width="36%" alt="Playback queue">
</p>

Swipe across the cover to change tracks, pull down to collapse the player or tap to see lyrics. Set how long playback controls stay visible or keep the screen awake while listening.

- **Lyric loops** — Press and hold a lyric line, drag to select up to four consecutive lines, then release to loop the passage. Practice at 0.5×, 0.75× or normal speed.
- **iPod player** — Switch to iPod mode to control playback with the wheel and toggle between cover art and a live spectrum display.
- **Queue** — Search by song, artist or album. Hold a handle to reorder tracks, check the remaining time or save the queue as a playlist.
- **Library** — Pull to refresh Home, My Music or a playlist. Sort by title or artist and use the alphabetical index to jump through Chinese and international tracks.
- **Audio** — Choose a playback quality, check the active output and adjust device volume in the player. Options depend on track access and device support.
- **System lyrics** — Enable lock screen lyrics and ColorOS Fluid Cloud lyrics independently. Adjust timing for each song.

Continuous karaoke remembers vocal and backing levels across tracks. Press and hold to hear the original vocals. If a backing track is unavailable, Feather plays the original recording.

**Send listening history to your computer.** Sign in to the same KuGou account on both devices and connect to the same local network. On your computer, open Replay → LAN sync and select the phone pairing option. On Android, open Settings → Account and sync and scan the QR code or enter the pairing code. Your phone automatically sends listening history and track details to the computer. The desktop archive stays on the computer, even after unpairing.

## Desktop features

### Immersive stages and lyrics

Click the album cover in the player bar to open an immersive stage. Reorder the nine layouts and add your favorites to the shortcut menu.

Fading Dialogue places duet lyrics on opposite sides. Assign a range of lines to a singer or swap sides. Local backups include your assignments. Switch between Gallery and Sleeves in the cover view, or adjust the angle, length and brightness of the solo spotlight.

On the vinyl stage, click the record label to play or pause, or drag the grooves to scratch. Drag the needle to seek or return it to its rest to pause.

In the rain scene, handwritten lyrics appear in reading order and long lines wrap. In portrait windows, lines made up entirely of Chinese characters can run vertically.

Lyrics support translations, romanization, timing adjustments, word-level karaoke highlighting and classic line highlighting. The share control at the top of the stage exports one to four selected lines as a 1080p poster.

### Dual-track karaoke

In **Musicman**, enable **Karaoke** to adjust the vocal and backing tracks independently. Set vocals to zero for instrumental playback. Hold `V` to hear the original vocals and release it to restore the mix.

For NetEase tracks with line timings only, Musicman searches KuGou by title and artist for word timings and verifies the recording. When a match is available, karaoke switches both audio and lyrics to KuGou without requiring a KuGou login. Exiting karaoke resumes the original NetEase track at the current position.

### Music services and accounts

Feather supports simultaneous sign-in to KuGou and NetEase Cloud Music. The sidebar switches between services while preserving each queue and playback position. Feather restores the last selected service on launch.

**Local music** — Drop in audio files to play them or scan a folder to browse by artist and album.

**NetEase Cloud Music** lets you browse **Charts** and **New Releases** without signing in. Filter charts by name, preview the top three tracks on featured charts or play a whole chart. Browse all new releases or choose Mandarin, Western, Korean or Japanese, then filter by title, artist or album.

Scan the QR code with the NetEase app for daily recommendations, Private Roam, personal listening rankings and playlist management. If Charts is hidden, expand the sidebar and select **Show charts** from the menu next to Discover.

Quality settings include standard, high, lossless and Hi-Res. The player displays the actual stream quality and supports line-timed LRC and word-timed YRC lyrics. Standard playback requires full access to the recording. Feather does not automatically switch services for unavailable or preview-only tracks.

**KuGou** provides daily recommendations, Personal FM, charts, new releases and playlists. Personal FM includes personalized recommendations, Indie Gems for less familiar tracks and Chorus Preview for direct access to the chorus. Feather attempts to claim daily listening VIP benefits by default when signed in. KuGou determines eligibility. To disable this feature, search settings for **Automatically claim Kugou VIP**.

On the home page, **Because you like** recommends related songs based on recent repeat plays and displays the reason for each selection. **Long time no see** highlights a favorite each day and shows the number of days since its last play.

### Xiaoyu, the desktop companion

Enable **Show Xiaoyu on the desktop** in **Settings → Personalization**. Xiaoyu sways to slower songs, taps along to faster tracks and reacts when you change tracks, favorite a song or drag the progress bar.

Enable **Feather announcements** to have Xiaoyu display the title and artist on a feather when the track changes. The announcement stays visible for three seconds, or longer if the text needs to scroll.

Double-click Xiaoyu to play or pause, scroll to adjust the volume, or press and hold to drag Xiaoyu across the desktop. You can change the size, keep Xiaoyu on top, enable quiet mode or click-through, and hide Xiaoyu automatically in fullscreen or on stage.

### Mini player, desktop lyrics and shortcuts

The title bar opens the iPod mini player. Drag the wheel to adjust volume or double-click the display to switch between artwork and the spectrum analyzer. The player supports always-on-top mode and scrolling titles in a pixel font.

Desktop lyrics appear in a movable, borderless window with four color schemes. The second line can display the next lyric or a translation. Locking the window passes clicks through to underlying applications. macOS also supports menu bar lyrics. Feather can continue playback in the system tray when the main window closes. The tray menu provides track controls and an exit command.

| Default shortcut | Action |
| --- | --- |
| Space | Play or pause |
| Left and right arrows | Seek backward or forward |
| `Ctrl/⌘ + K` | Search |
| `Ctrl/⌘ + D` | Toggle desktop lyrics |
| `Ctrl/⌘ + L` | Locate the current track |

Settings allow shortcut reassignment and control whether double-clicking a playlist track replaces the queue or inserts a single track.

### Audio engine and effects

The Rust engine streams formats including FLAC, MP3 and OGG. Loudness normalization reduces volume differences between albums. Output gain compensation supports quiet recordings and high-impedance headphones.

Transition options include Smart Rhythm for track endings, a two-track crossfade, gapless playback for live albums and DJ sets, and an option to disable transitions.

The ten-band equalizer includes 12 presets covering vocals, bass, classical music and night listening. Additional options include KuGou multitrack effects, spatial presets and convolution reverb using imported impulse responses. The player bar supports switching output devices during playback.

### Playlists, downloads and network storage

**Smart playlists** use editable rules and sorting criteria. Old Favorites selects liked songs with no plays in 90 days. After Hours collects frequent plays between 10 p.m. and 5 a.m. A Year Ago lists tracks played in the same month last year.

Sidebar items can be reordered, pinned or hidden. Playlists support sorting by title or date added. Local snapshots keep playlist contents available for offline browsing.

- **Downloads** support batch selection from playlists and the queue, FLAC or 320 kbps audio, one to four concurrent transfers, embedded artwork, bilingual `.LRC` files, per-playlist folders and retries from alternate sources.
- **Music Cloud** uploads local audio to KuGou, with folder uploads and track matching.
- **LAN relay** discovers devices on the local network for queue browsing, remote playback control and lossless streaming. WebDAV supports data synchronization across networks.
- **Extensions** use the [community plugin catalog](https://github.com/HaydenXue/melune-plugins) for playlist import and library tools. See the [plugin specification](docs/PLUGIN_SPEC.md) for development details.

### Echo Cards and Replay

<p align="center">
  <img src="docs/screenshots/feather/echo-calendar.jpg" width="78%" alt="December listening calendar">
</p>

Open a monthly edition to see the days you listened. Select a date to check listening time and play count. The annual edition highlights your most played song, favorite listening hour and a track for each month.

Feather records listening statistics locally. On desktop, Echo Cards collects monthly and annual editions by year. You can hide, reorder or pin the module in sidebar settings. Open a cover, turn pages with the arrow keys and press Esc to close. The last page lets you replay tracks, save a playlist or export a poster. Current editions are previews. Completed months are saved locally. JSON backups include statistics, dialogue assignments and preferences and exclude login credentials.

Two computers on the same network signed in to the same KuGou account can pair with a code and merge their Replay archives.

### AI services and data use

AI features are disabled by default. In **Preferences → AI services**, select [OpenCode Go](https://opencode.ai/docs/console/go/) or a Chat Completions–compatible provider, enter an API key and test the connection.

- **Ask for a mix** creates a playlist preview from a request such as “Select 45 minutes of favorites for a night drive.”
- **Playlist organization and text import** group favorites or match tracks from a pasted list of titles.
- **Stage Director** schedules lighting and stage changes for individual songs. Arrangements support timeline previews and local storage. The selected stage persists across tracks.
- **Yesterday’s Echoes and Music Magazine** support listening history queries and magazine generation with PNG cover export.

API keys and generated results are encrypted locally. Connection tests and generation requests may consume provider quota or incur charges. The privacy section below describes the data sent for each feature.

### Appearance

The app icon is available in black and yellow or white and red. Themes include light, dark and system modes. The accent color can be fixed or derived from album artwork, which also sets the ambient glow at the top of the window. The player bar supports frosted glass, liquid glass or no glass effect.

Font presets use locally installed fonts, including PingFang, Source Han Sans, HarmonyOS Sans and LXGW WenKai. Use `Ctrl/⌘` with plus or minus to scale the interface.

<details>
<summary>Technical details and privacy</summary>

**How karaoke matches** — When NetEase only provides line timings, Musicman searches KuGou by title and artist for word timings and checks the recording. Starting karaoke switches both audio and lyrics to KuGou; leaving it resumes the original NetEase recording at the current position.

**AI requests** — Connection tests and generation requests require user action. Depending on the feature, providers receive prompts, candidate track details, pasted text or listening summaries of up to 24 tracks. Stage Director uses track metadata and lyric timings by default. Sending lyric text requires separate consent.

**Built-in services** — NetEase API access runs on the bundled [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) inside the app, so no separate server is needed. NetEase login data is encrypted and stored separately on this machine and is never shared with KuGou's session. Feather is an independent third-party client with no affiliation to either service.

**Local first** — Play statistics, playlist caches, settings and AI results are stored locally, kept separate per platform and account. Replay LAN sync transfers directly between your two computers.

</details>

<details>
<summary>Build from source</summary>

You need stable Rust, Node.js 22 or later, and pnpm. On macOS install the Xcode Command Line Tools. On Windows install Visual Studio's Desktop development with C++ workload and the WebView2 Runtime. The `server` folder is a git submodule, so clone with submodules.

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

After stopping the dev server, run the packaging command for your platform from the repository root. The scripts move verified DMG and APK files to the project root and keep only the latest build of each format.

| Platform | Build command | Output |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather-<version>.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |
| Android ([JDK 21 · SDK 35 · NDK 27](CONTRIBUTING.md)) | `pnpm apk:debug` / `pnpm apk:release` | `Feather-<version>.apk` |

Run the checks after making changes:

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## Credits and license

Feather is a fork of [MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 by Hayden Xue and contributors. It retains the [GPL-3.0-only license](LICENSE) and builds on the original glass effects, floating lyrics and audio engine. See the [third-party notices](THIRD_PARTY_NOTICES.md) for additional credits.

The Android player layout, gestures and playlist index draw inspiration from [Sonify](https://github.com/XiaoZhi0729/Sonify). Echo Cards adapt the page turn and return motion from [SPW-Echo](https://github.com/GaBoron/SPW-Echo). See the [MIT notice](THIRD_PARTY_NOTICES.md#spw-echo).

Follow the terms of the music services you use and only save music you have permission to keep. See also the upstream [“Strict Prohibition on Resale” notice](https://github.com/HaydenXue/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.en.md).

To support the project, star the repository or submit bug reports and feature requests through [Issues](https://github.com/Pankiller1/Feather/issues).
