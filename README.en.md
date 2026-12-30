<p align="center">
  <img src="design/feather-air/line/Feather.png" width="96" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center">A desktop player for KuGou and NetEase Cloud Music · word-by-word lyrics · karaoke · smart playlists</p>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 or later on Apple silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
</p>

Feather is an open-source music player for macOS and Windows. Click the album cover in the player bar to watch a record spin or sing along as the lyrics light up word by word.

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="Vinyl Stage with the sample album Afterlight">
</p>

## Download

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg"><img src="https://img.shields.io/badge/Download-macOS%20DMG-000000?style=for-the-badge&logo=apple" alt="Download the macOS DMG"></a>
  <a href="https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe"><img src="https://img.shields.io/badge/Download-Windows%20EXE-0078D4?style=for-the-badge&logo=windows" alt="Download the Windows EXE"></a>
</p>

| Platform | Installer | How to install |
| --- | --- | --- |
| macOS 12 or later · Apple silicon | [DMG 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | Open the disk image and drag Feather to Applications. The app uses an ad hoc signature and has not been notarized by Apple. |
| Windows x64 | [EXE 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | Run the installer and follow the prompts. The installer is unsigned, so Windows may list the publisher as unknown. |

[1.2.4 release notes](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.4) · [All releases](https://github.com/Pankiller1/Feather/releases)

## Screenshots

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="Cover Gallery with synchronized lyrics">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="Two lines of karaoke lyrics under a neon sign">
</p>

<p align="center"><sub>Left: Cover Gallery · Right: Musicman karaoke</sub></p>

## Features

### Two services, one player

- Switch between KuGou and NetEase Cloud Music from the top of the sidebar. Stay signed in to both and keep your last choice after a restart.
- NetEase supports QR sign-in, recommendations and radio, listening history, playlist management, and standard, high, lossless and Hi-Res quality.
- When you sign in to KuGou, Feather tries to claim daily listening benefits and request an upgrade by default. KuGou determines eligibility. Search for **Automatically claim Kugou VIP** in settings to turn this off.

### Immersive stage and karaoke

- Arrange eight stages in your own order: Studio Split, Soft Glow, Vinyl Stage, Cover Gallery, Solo, Ink & Rouge, Musicman and Endless Rain.
- Lyrics light up word by word with translations and romanization. Adjust the appearance, size and timing offset.
- Turn on karaoke in Musicman to mix vocals and backing tracks separately. Hold `V` to hear the original vocals.

### Desktop playback

- iPod mini player: drag around the wheel to change the volume and double-click the screen to switch between cover and spectrum.
- Floating desktop lyrics stay above other windows, and macOS also shows live lyrics in the menu bar.
- Keep playing in the system tray after closing the window. Choose frosted or liquid glass for the player bar.

### Playback and sound

- Four transition modes for track changes: smart rhythm, soft crossfade, gapless and off.
- Loudness normalization, a ten-band equalizer and 12 presets.

### Smart playlists and AI

- Build playlists from rules such as play count, favorites, night-time plays and what you played the same month last year, with custom rules and ordering.
- Optional AI features: ask for a mix, organize favorites, import a list from text, stage director, yesterday's echoes and a music magazine.

### Replay

- Revisit top artists and tracks by month, quarter or year. Play the full selection or export a poster.
- Pair two computers on the same network with a code to sync your Replay archive.

### Local music and extensions

- Drop in audio files to play them or scan a folder to browse by artist and album.
- The extension store uses the [MELUNE catalog](https://github.com/HaydenXue/melune-plugins). Check the source and permissions before installing.

## Get started in three steps

1. Install and open Feather.
2. Choose KuGou or NetEase Cloud Music at the top of the sidebar and sign in with a QR code.
3. Play a song and click the cover in the player bar to enter the immersive stage.

<details>
<summary>Karaoke, AI and online services</summary>

**Karaoke** — Choose **Musicman** in the immersive stage and click **Karaoke** on a supported track. Hold `V` to hear the original vocals and release it to return to your mix.

When NetEase only provides line timing, Musicman searches KuGou by title and artist for word timings. Turning on karaoke switches both audio and lyrics to KuGou. When you exit, the original NetEase recording resumes at the current position. No KuGou login is required.

**AI playlists** — Set up [OpenCode Go](https://opencode.ai/docs/console/go/) or a Chat Completions provider in **Preferences → AI services**. Try “Pick 45 minutes of my favorites for a night drive” in **Ask for a mix**, then refine the preview.

AI is off by default. Feather encrypts your key on this device. Tests and generation may incur charges. Depending on the feature, your provider receives your request, candidate track details, pasted text or listening summaries. The stage director only sends lyric text if you opt in separately.

The desktop client includes [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) and requires no separate server. Feather is an independent third-party client with no affiliation to either service.

The extension store uses the [MELUNE catalog](https://github.com/HaydenXue/melune-plugins). Check the source and permissions before installing. Developers can read the [plugin specification](docs/PLUGIN_SPEC.md).

</details>

<details>
<summary>Before you use Feather</summary>

- The installers are not notarized or digitally signed, so the system may warn about an unknown publisher on first launch.
- NetEase only plays tracks your account can play in full. Feather does not switch sources for tracks that are preview-only or unavailable.
- Download only music you have permission to save and follow the terms of the service you use.

</details>

<details>
<summary>Build from source</summary>

Install stable Rust, Node.js 22 or later, and pnpm. On macOS, install the Xcode Command Line Tools. On Windows, install Visual Studio’s Desktop development with C++ workload and the WebView2 Runtime. Clone the repository with its `server` submodule.

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

Stop the development server and run the command for your platform from the repository root. After verification, the macOS build keeps only the latest `Feather.dmg` in the project root.

| Platform | Build command | Output |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

### Run the tests

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## Credits and license

Feather is based on [MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 by Hayden Xue and contributors. It retains the [GPL-3.0-only license](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for additional credits.

Download only music you have permission to save and follow the terms of the service you use. See also the [upstream “Strict Prohibition on Resale” notice](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.en.md).

If Feather is useful to you, a star on the repository is welcome.
