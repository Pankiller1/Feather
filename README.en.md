<p align="center">
  <img src="design/feather-air/line/Feather.png" width="120" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a></p>

Feather is an open-source music player for macOS. Start with a folder of music, then click the album cover in the player bar to fill the window with lyrics, a spinning record, or a gallery of covers.

**[Download Feather 1.0.0 (DMG)](https://github.com/Pankiller1/Feather/releases/download/feather-v1.0.0/Feather_1.0.0_aarch64.dmg)** · [Latest release](https://github.com/Pankiller1/Feather/releases/latest)

Requires a Mac with Apple silicon and macOS 12 or later. Open the DMG and drag Feather to your Applications folder. Apple has not notarized this build. Other platforms have not been verified for this release.

## Features

| Feature | What you can do |
| --- | --- |
| **Local library** | Drop FLAC, MP3, or WAV files into the window to play them. Scan a folder to read embedded artwork and tags, then browse by album, artist, or folder. |
| **Discovery** | Explore daily picks, personal FM, charts, and new releases, or search for songs, artists, albums, and playlists. |
| **Play queue** | See the play order and remaining time in the main window and mini player. Play a song next, drag to reorder, undo removals, or clear upcoming songs to stop after the current track. Previous retraces your listening history on shuffle. |
| **Smart Playlists** | Listen to your most played tracks from the last seven days or combine rules for artists, likes and play counts. Playlists saved from the queue and Replay keep their order. Feather stores them and your custom rules on this Mac for each account. |
| **Interface** | Change song list density, pin or hide sidebar items, and rearrange them in appearance settings. Search settings to jump directly to a control. |
| **Transitions and timing** | Use gapless playback for live albums or fades between tracks on a mixed playlist. Choose from five speeds between 0.75× and 2×. Stop after the current track or set a timer for 15, 30, or 60 minutes. |
| **Sound controls** | Adjust bass, vocals, and treble with a ten-band equalizer. Normalize loudness across albums or import an impulse response to hear how a track sounds in a different space. |
| **Immersive stages** | Choose from seven layouts, follow lines or individual words, and adjust timing. Soft Glow pairs Chinese calligraphy and English italics with a quill that follows word timings. Select **Aa** to switch back to Classic Glow. |
| **KTV sing-along** | Two staggered lines of lyrics sit near the bottom of the window. Words change color as you sing. During the last four seconds of the intro or a longer instrumental break, four dots fade out one by one to cue your entrance. |
| **Desktop lyrics** | Drag lyrics into position, then lock the overlay so clicks pass through to the window underneath. Show the next line or a translation when available. |
| **Replay** | Explore monthly, quarterly and yearly listening time, peak hours, top tracks and artists. Play the tracks or export a poster. New plays count after 30 seconds or half the track, whichever comes first. Optional LAN sync shares Replay statistics between computers signed in to the same account. |

## Play your first track

1. Open **Local Music → Add Folder** in the sidebar and select a music folder.
2. Play a track and click its cover in the bottom bar to open the immersive stage.
3. To sing along, choose **KTV** from the mode menu at the top of the stage. The Flow background blends colors from the album cover into a slow-moving gradient behind a gently pulsing Feather neon sign.

Choose **Studio Split**, **Soft Glow**, or **Solo** to follow the lyrics. Try **Vinyl Stage** or **Cover Gallery** for album art. **Ink & Rouge** draws the lyrics stroke by stroke.

In Feather, press `⌘ D` to show lyrics over other windows. Press `⌘ K` to search and Space to play or pause. Open **Replay** in the sidebar to revisit the songs you played most this month.

## Extensions and online services

Sign in with a KuGou account to access cloud playlists and your private music library. Feather is an independent third-party client with no affiliation to KuGou.

**Extensions → Desktop Store** uses [MELUNE’s desktop catalog](https://github.com/HaydenXue/melune-plugins). Availability changes as the upstream catalog evolves. Feather 1.0.0 checks plugin compatibility against the MELUNE 2.8.5 host API. Review the source and permissions before importing local extensions. See the [plugin specification](docs/PLUGIN_SPEC.md) for development details.

## Build on macOS

Install the Xcode Command Line Tools, stable Rust, Node.js 22 or later, and pnpm. Clone the repository with its `server` submodule.

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

Stop the development server, then run the following command from the repository root to build the app and disk image.

```sh
npx @tauri-apps/cli@2 build --bundles app,dmg --ci
```

Under `src-tauri/target/release/bundle/`, look for `macos/Feather.app` and the disk image in `dmg/`. The default build uses an ad hoc signature and is not notarized by Apple.

### Run the tests

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## Credits and license

Feather is based on [MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 by Hayden Xue and contributors. It retains the [GPL-3.0-only license](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for additional credits.

Download only music you have permission to save and follow the terms of the service you use. See also the [upstream “Strict Prohibition on Resale” notice](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.en.md).
