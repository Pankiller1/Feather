<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="88" alt="Feather (black and yellow)">
  <img src="src-tauri/icons/white-red-256.png" width="88" alt="Feather (white and red)">
</p>

<h1 align="center">Feather 羽·音</h1>

<p align="center"><strong>An immersive open-source music player crafted for listening</strong><br>9 lyric &amp; vinyl stages, dual-track karaoke, Xiaoyu desktop companion, iPod mini player &amp; Echo Cards</p>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 or later on Apple silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
  <img src="https://img.shields.io/badge/Android-6%2B-26734D?style=flat-square&logo=android" alt="Android 6+">
</p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg"><img src="https://img.shields.io/badge/Download-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="Download macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe"><img src="https://img.shields.io/badge/Download-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="Download Windows EXE"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk"><img src="https://img.shields.io/badge/Download-Android%20APK-26734D?style=for-the-badge&logo=android" alt="Download Android APK"></a>
</p>

<p align="center">
  <a href="#download--install">Install &amp; Checksums</a> ·
  <a href="https://github.com/Pankiller1/Feather/releases/tag/feather-v1.3.2">1.3.2 Release Notes</a> ·
  <a href="https://github.com/Pankiller1/Feather/releases">All Releases</a>
</p>

<p align="center">
  <img src="docs/screenshots/feather/poem.jpg" width="100%" alt="Soft Glow immersive lyrics stage">
</p>

Feather is a cross-platform open-source music player. The desktop apps (macOS & Windows) are built with Tauri, Vue, and a native Rust audio engine supporting **KuGou, NetEase Cloud Music, and local libraries**. The Android app supports KuGou, continuous karaoke, and LAN Replay history sync to your computer.

## Highlights

- **9 Immersive Stages** — Including Soft Glow, an interactive vinyl deck with scratching and needle seeking, handwritten rain-glass lyrics, split-screen duet stage, and a 3D cover gallery. Supports translations, romanization, timing offset, and 1080p lyric poster export.
- **Dual-Track Karaoke** — Mix vocal and backing levels independently and hold to preview original vocals. NetEase line-timed tracks can automatically match KuGou word timings and backing audio; Android adds continuous karaoke and A–B lyric loops.
- **Dual Services + Local Music** — Sign in to KuGou and NetEase simultaneously on desktop with isolated queues and playback positions, plus drag-and-drop or folder-scanned local libraries.
- **Native Rust Audio Engine** — Streams FLAC, MP3, and OGG with loudness normalization, output gain, Smart Rhythm / crossfade / gapless transitions, a 10-band EQ (12 presets), spatial effects, and custom IR convolution reverb.
- **Xiaoyu Companion & iPod Mini Player** — Xiaoyu reacts to tempo and track changes with feather announcements on desktop; both desktop and Android feature a click-wheel iPod mini player.
- **Echo Cards & Replay** — Local monthly listening calendars and annual editions you can flip through, replay, or export as posters, with LAN archive sync across devices.

## Visual Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/vinyl.jpg" alt="Vinyl stage" width="100%"><br>
      <sub><b>Vinyl Stage</b> · Click to play/pause, drag grooves to scratch, move needle to seek</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/ktv.jpg" alt="Dual-track karaoke stage" width="100%"><br>
      <sub><b>Dual-Track Karaoke</b> · Independent vocal/backing mix, hold <code>V</code> for original</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/covers.jpg" alt="Cover gallery stage" width="100%"><br>
      <sub><b>Cover Gallery</b> · 3D album showcase with artwork-derived ambient glow</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/feather/echo-calendar.jpg" alt="Echo Cards listening calendar" width="100%"><br>
      <sub><b>Echo Cards</b> · Monthly listening calendars and annual highlight editions</sub>
    </td>
  </tr>
</table>

## Desktop (macOS · Windows)

### Stages, Companion & Appearance
- **Customizable Stages**: Reorder 9 layouts and pin favorites. Assign duet roles in Fading Dialogue (saved in local backups), enjoy reading-order handwritten lyrics on rainy glass (with vertical Chinese layout in portrait windows), and tune spotlight lighting on the solo stage.
- **Xiaoyu Desktop Companion**: Enable in **Settings → Personalization**. Sways to slow songs, taps along to fast tracks, and announces track changes on a feather (**Feather announcements**). Supports double-click play/pause, scroll volume, dragging, always-on-top, quiet mode, click-through, and auto-hide in fullscreen/stage.
- **iPod Mini Player & Desktop Lyrics**: Open the click-wheel iPod mini player from the title bar (volume wheel, artwork/spectrum toggle, scrolling pixel font). Borderless desktop lyrics offer 4 themes, next-line/translation display, click-through lock, macOS menu bar lyrics, and system tray playback.
- **Appearance**: Black-and-yellow or white-and-red app icons, light/dark/system themes, artwork-derived accent and ambient glow, frosted/liquid/flat glass bars, local font presets, and `Ctrl/⌘ + / -` UI scaling.

### Services & Audio Engine
- **KuGou**: Daily recommendations, Personal FM (including Indie Gems and Chorus Preview), charts, new releases, playlists, **Because you like**, and **Long time no see**. Attempts daily listening VIP claim by default (can be disabled in settings).
- **NetEase Cloud Music**: Browse charts and regional new releases without signing in; QR login unlocks daily picks, Private Roam, rankings, favorites, and playlists with up to Hi-Res audio and word-timed YRC lyrics.
- **Audio Workbench**: Loudness normalization, output gain compensation, Smart Rhythm / crossfade / gapless transitions, 10-band EQ, KuGou multitrack effects, spatial presets, custom IR convolution reverb, and live output device switching.

### Playlists, Sync & Optional AI
- **Smart Playlists & Snapshots**: Editable rules such as Old Favorites (90 days unplayed), After Hours, and A Year Ago. Reorder/pin/hide sidebar items and browse playlists offline via local snapshots.
- **Downloads, Cloud & Relay**: Batch FLAC / 320 kbps downloads (with embedded artwork and bilingual `.LRC`), KuGou Music Cloud uploads, LAN relay remote control and lossless streaming, WebDAV sync, and [community plugins](https://github.com/HaydenXue/melune-plugins) ([Plugin Spec](docs/PLUGIN_SPEC.md)).
- **Echo Cards & Replay**: Browse monthly/annual cards with arrow keys, replay or export posters, back up statistics/preferences as JSON (without credentials), and merge Replay archives between two computers over LAN.
- **AI Services (Opt-in)**: Configure [OpenCode Go](https://opencode.ai/docs/console/go/) or any Chat Completions–compatible provider in **Preferences → AI services** for **Ask for a mix**, **Playlist organization & text import**, **AI lyric translation**, and **Yesterday's Echoes / Music Magazine**. Use the sparkle button on the desktop immersive stage to translate missing lines into the interface language or remove saved AI translations.

### Shortcuts

| Default shortcut | Action |
| --- | --- |
| `Space` | Play / pause |
| `←` / `→` | Seek backward / forward |
| `⌘/Ctrl + K` | Search |
| `⌘/Ctrl + D` | Toggle desktop lyrics |
| `⌘/Ctrl + L` | Locate current track |
| Hold `V` (Karaoke) | Temporarily hear original vocals |

> Shortcuts can be rebound in Settings, along with double-click queue behavior.

## Android

<p align="center">
  <img src="docs/screenshots/feather/player.jpg" width="34%" alt="Android player">
  &nbsp;&nbsp;
  <img src="docs/screenshots/feather/queue.jpg" width="34%" alt="Android playback queue">
</p>

- **Fluid Gestures & System Lyrics**: Swipe cover to switch tracks, pull down to collapse, tap for lyrics. Customize control auto-hide and keep-screen-awake; toggle lock screen lyrics and ColorOS Fluid Cloud lyrics independently with per-song timing offset.
- **Continuous Karaoke & Lyric Loops**: Mix vocal and backing levels across tracks and press-and-hold for original vocals. Long-press and drag across 1–4 lyric lines to loop a passage at 0.5×, 0.75×, or 1× speed.
- **iPod Mode**: Switch to the click-wheel iPod view in the player and toggle between artwork and a live spectrum display.
- **Queue & Library**: Search the queue, hold handles to reorder, view remaining time, or save as a playlist. Pull to refresh, jump via the A–Z index, switch stream quality, and manage audio output routes and volume.
- **Echo Cards & PC Sync**: Flip through monthly Echo Cards and save posters to your gallery. Pair with your desktop over LAN (same KuGou account) to automatically send listening history to your computer's Replay archive.

## Download & Install

| Platform | Installer (v1.3.2) | Notes |
| --- | --- | --- |
| macOS 12+ · Apple Silicon | [DMG](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | Open the disk image and drag Feather to Applications. Ad hoc signed, not Apple-notarized. |
| Windows x64 | [EXE](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | Run the setup wizard. Unsigned installer, so Windows may warn of an unknown publisher. |
| Android 6.0+ | [APK](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/Feather_1.3.2_universal.apk) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.3.2/SHA256SUMS.txt) | Open to install. Back up data before uninstalling if replacing an older build with a different signature. |

On desktop, open **Settings → About Feather** to copy version info or click **Check for Updates**.

<details>
<summary>Technical details &amp; privacy</summary>

- **Cross-service karaoke matching**: When a NetEase track only has line timings, Musicman searches KuGou by title and artist for word timings and verifies the recording. Entering karaoke switches audio and lyrics to KuGou without requiring a KuGou login; exiting resumes the NetEase track at the current position.
- **AI data scope**: Disabled by default and only triggered on user action. Providers receive prompts, candidate track metadata, pasted text, or listening summaries (up to 24 tracks). After confirmation, lyric translation sends only missing lines and their indices in batches of up to 40. Provider charges may apply. API keys and outputs are encrypted locally.
- **Bundled API & independence**: Desktop bundles [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) for NetEase access. KuGou and NetEase sessions are encrypted and stored separately on-device. Feather is an independent third-party client with no affiliation to either service.
- **Local first**: Listening statistics, playlist caches, settings, and AI history stay on your machine per platform and account. LAN Replay sync transfers directly between devices.

</details>

<details>
<summary>Build from source</summary>

Requires stable Rust, Node.js 22+, and pnpm. Install Xcode Command Line Tools on macOS, or Visual Studio's *Desktop development with C++* workload and WebView2 Runtime on Windows. Clone with submodules to include `server`:

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

Packaging commands (verified DMG/APK builds are placed in the repository root, keeping only the latest per format):

| Platform | Build command | Output |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather-<version>.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |
| Android ([JDK 21 · SDK 35 · NDK 27](CONTRIBUTING.md)) | `pnpm apk:debug` / `pnpm apk:release` | `Feather-<version>.apk` |

Checks & tests:

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## Credits & License

Feather is a fork of [MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 by Hayden Xue and contributors, licensed under [GPL-3.0-only](LICENSE). Glass effects, floating lyrics, and the audio engine build upon the upstream project. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full attributions.

The Android player layout, gestures, and alphabetical index draw inspiration from [Sonify](https://github.com/XiaoZhi0729/Sonify). Echo Cards adapt page-turn and return animations from [SPW-Echo](https://github.com/GaBoron/SPW-Echo) (see the [MIT notice](THIRD_PARTY_NOTICES.md#spw-echo)).

Please follow the terms of the music services you use, only save content you have permission to keep, and respect the upstream [“Strict Prohibition on Resale” notice](https://github.com/HaydenXue/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.en.md).

If you enjoy Feather, consider starring the repository or sharing feedback via [Issues](https://github.com/Pankiller1/Feather/issues).
