<p align="center">
  <img src="design/feather-air/line/Feather.png" width="88" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a></p>

Feather is an open-source music player for macOS and Windows. Click the album cover in the player bar to watch a record spin or sing along as the lyrics light up word by word.

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="Vinyl player with the sample album Afterlight">
</p>

## Download Feather

| Platform | Installer | How to install |
| --- | --- | --- |
| macOS 12 or later · Apple silicon | [DMG 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | Open the disk image and drag Feather to Applications. The app uses an ad hoc signature and has not been notarized by Apple. |
| Windows x64 | [EXE 1.2.4](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/Feather_1.2.4_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.4/SHA256SUMS.txt) | Run the installer and follow the prompts. The installer is unsigned, so Windows may list the publisher as unknown. |

[1.2.4 release notes](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.4) · [All releases](https://github.com/Pankiller1/Feather/releases)

## Features

| Feature | What you can do |
| --- | --- |
| **KuGou and NetEase Cloud Music** | Stay signed in to both services. Switch between them to explore daily picks, save favorites and manage playlists. |
| **KuGou VIP** | When you sign in to KuGou, Feather tries to claim daily listening benefits and request an upgrade by default. KuGou determines eligibility. Search for **Automatically claim Kugou VIP** in settings to turn this off. |
| **Immersive stage** | Arrange eight layouts in your preferred order, follow word-by-word lyrics and mix vocals and backing tracks for karaoke. |
| **Desktop player** | Switch tracks in the iPod mini player or float lyrics over other windows. Choose frosted or liquid glass for the player bar. |
| **Playback and sound** | Play live albums without gaps or crossfade a mix. Adjust loudness normalization and the ten-band equalizer. |
| **Playlists** | Build playlists with rules such as play count. Optionally use AI to describe a mix, organize favorites or import a list from text. |
| **Replay** | Revisit top artists and tracks by month, quarter or year. Play the full selection or export a poster. |
| **Local music** | Drop in audio files to play them or scan a folder to browse by artist and album. |

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="Album cover gallery with synchronized lyrics">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="Two lines of karaoke lyrics under a neon sign">
</p>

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
