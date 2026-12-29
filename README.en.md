<p align="center">
  <img src="design/feather-air/line/Feather.png" width="120" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a></p>

Feather is an open-source music player for macOS and Windows. Start with a folder of music, then click the album cover in the player bar to fill the window with lyrics, a spinning record, or a gallery of covers.

## Download Feather

The 1.2.1 installer is available for macOS only. Windows users can still download 1.1.0.

| Platform | Installer | How to install |
| --- | --- | --- |
| macOS 12 or later · Apple silicon | [DMG 1.2.1](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.1/Feather_1.2.1_aarch64.dmg) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.2.1/SHA256SUMS.txt) | Open the disk image and drag Feather to Applications. The app uses an ad hoc signature and has not been notarized by Apple. |
| Windows x64 | [EXE 1.1.0](https://github.com/Pankiller1/Feather/releases/download/feather-v1.1.0/Feather_1.1.0_x64-setup.exe) · [SHA-256](https://github.com/Pankiller1/Feather/releases/download/feather-v1.1.0/SHA256SUMS.txt) | Run the installer and follow the prompts. The installer is unsigned, so Windows may list the publisher as unknown. |

[1.2.1 release notes](https://github.com/Pankiller1/Feather/releases/tag/feather-v1.2.1) · [All releases](https://github.com/Pankiller1/Feather/releases)

## What’s new in 1.2.1

- Open the mode menu at the top of the immersive stage and choose **Customize stages**. Drag the handles to reorder stages and check your favorites for quick access. You can always reach the others under **More stages**.
- You can also open **Preferences → Appearance & Type → Immersive stage shortcuts** or search settings by stage name. Feather remembers your choices after a restart.
- **KuGou karaoke** now explains why a backing track failed to load, including access restrictions, a different recording or a network timeout. Select **Retry** to request a fresh link.

## Features

| Feature | What you can do |
| --- | --- |
| **Local library** | Drop FLAC, MP3, or WAV files into the window to play them. Scan a folder to read embedded artwork and tags, then browse by album, artist, or folder. |
| **Switch services** | Stay signed in to KuGou and NetEase Cloud Music at the same time. Switch at the top of the sidebar and press Play when you return to resume listening. Both services share your local library. |
| **NetEase Cloud Music** | Search for songs and playlists. Select **Sign in to NetEase** in the top right and scan the QR code for daily picks, Liked Songs and your playlists. |
| **iPod Mini Player** | Open it from the title bar. Drag around the wheel to adjust volume and double-click the screen to switch between artwork and the spectrum. In light mode, the case takes its color from the cover. Click the feather in the bottom left to minimize the window. Long titles and artist names scroll independently. |
| **KuGou discovery** | Explore daily picks, personal FM, charts, and new releases, or search for songs, artists, albums, and playlists. |
| **KuGou recommendations** | Sign in to see **Because you like** picks based on songs you played on repeat in the past seven days or added to your favorites. **Long time no see** brings back a favorite you haven’t played in at least 90 days. |
| **Play queue** | See the play order and remaining time in the main window and mini player. Play a song next, drag to reorder, undo removals, or clear upcoming songs to stop after the current track. Previous retraces your listening history on shuffle. |
| **Smart Playlists** | Listen to your most played tracks from the last seven days or combine rules for artists, likes and play counts. Playlists saved from the queue and Replay keep their order. Feather stores them and your custom rules locally for each account. |
| **Interface** | Change song list density, pin or hide sidebar items, and rearrange them in appearance settings. Search settings to jump directly to a control. |
| **Transitions and timing** | Use gapless playback for live albums or fades between tracks on a mixed playlist. Choose from five speeds between 0.75× and 2×. Stop after the current track or set a timer for 15, 30, or 60 minutes. |
| **Sound controls** | Adjust bass, vocals, and treble with a ten-band equalizer. Normalize loudness across albums or import an impulse response to hear how a track sounds in a different space. |
| **Immersive stages** | Choose from eight layouts, follow lines or individual words, and adjust timing. Soft Glow pairs Chinese calligraphy and English italics with a quill that follows word timings. Select **Aa** to switch back to Classic Glow. |
| **Endless Rain** | Album colors tint a rainy street at night. Handwritten lyrics appear on the misted glass as each word is sung, then fade back into the mist. Select **Aa** to change the text size or choose Drizzle, Steady or Heavy rain. |
| **Musicman** | Sing along with two staggered lines of lyrics near the bottom of the window. Words change color as you sing. During the last three seconds of the intro or a longer instrumental break, three dots fade out one by one to cue your entrance. |
| **Desktop lyrics** | Drag lyrics into position, then lock the overlay so clicks pass through to the window underneath. Show the next line or a translation when available. |
| **Replay** | Explore monthly, quarterly and yearly listening time, peak hours, top tracks and artists. Play the tracks or export a poster. New plays count after 30 seconds or half the track, whichever comes first. Optional LAN sync shares Replay statistics between computers signed in to the same account. |

### Optional AI features

Open **Preferences → AI services**, enable AI, choose a provider, enter your API key, test the connection and save. AI is off by default. Tests and generation may consume your allowance or incur charges. The desktop app encrypts your key locally. Enter it again when changing endpoints.

Select **[OpenCode Go](https://opencode.ai/docs/console/go/) · Subscription** and use a key from the subscribed workspace. Go is designed for coding agents and may restrict models by workspace or client. You can also use a custom Chat Completions provider.

In 1.2.2, search the model list by name or ID. For example, type `1214` and select **DeepSeek V4.1 Flash 1214** to use `deepseek-v4.1-flash`. Click the refresh button to update the list. Feather caches the public Go list locally for six hours and keeps the last successful result if a refresh fails. Custom providers use their own `/models` endpoint and the list stays in memory while the page is open. You can enter an ID manually even without a list.

- In Search, choose **Ask for a mix** and try “45 minutes of my favorites for a night drive.” Preview the results, then try “Keep the first five and make the rest calmer.” Feather uses known tracks and optional catalog searches. AI receives your request and filters, plus titles, artists and albums for up to 100 candidates when matching a style.
- Open **Playlist organizer** in Smart Playlists or from a playlist page. Enter genres such as “C-Pop, K-Pop, Rock” or describe your own groups. Feather checks available KuGou track tags first. AI can resolve missing or conflicting tags in batches of up to 60 track descriptions. Turn that option off to use tags alone. Unresolved tracks go to Needs review. Move tracks, rename groups and save your selections as new local playlists. The original stays intact.
- Duplicate checks, version checks and rediscovery use local data. **Import text** sends your pasted text to AI and matches the results against known tracks. You can also search the active catalog for missing tracks. Remove private information before submitting.
- Click the sparkle button on the immersive stage to open **AI stage director**. Lighting follows playback and is saved per track and stage. Changing tracks keeps the selected mode. The director shares track details, your brief and lyric timing. Sharing lyric text requires a separate opt-in.
- With KuGou selected, open **Echoes** from Home or Replay to ask about your listening history. Create weekly, monthly or yearly issues in Replay’s **Music magazine** and export the cover. Generation shares your question and listening summaries for up to 24 tracks.

## Play your first track

1. Open **Local Music → Add Folder** in the sidebar and select a music folder.
2. Play a track and click its cover in the bottom bar to open the immersive stage.
3. To sing along, choose **Musicman** (formerly KTV) from the mode menu at the top of the stage. The Flow background blends colors from the album cover into a slow-moving gradient behind a gently pulsing Feather neon sign.

For KuGou songs with separate vocal and backing tracks, click **Karaoke** at the top of Musicman. Choose **Original**, **Guide** (30% vocals) or **Backing**, or adjust the two levels separately. Hold `V` to hear the original and release it to return to your mix. Closing the panel keeps the mix active until you change songs or leave Musicman. Karaoke requires no AI or microphone. Backing vocals stay on whichever track contains them.

Try **Studio Split** or **Soft Glow** to read along. In **Solo**, each word lights up as it’s sung, followed by two reflections in turn. Words stay lit until the line fades out. Songs without word timings show a full line at once. **Ink & Rouge** pairs each line and its optional translation with a splash of spray paint in a single color. For album art, switch to **Vinyl Stage** or **Cover Gallery**.

Press `⌘ D` (`Ctrl+D` on Windows) to toggle desktop lyrics, `⌘ K` (`Ctrl+K` on Windows) to search, and Space to play or pause. Open **Replay** in the sidebar to revisit the songs you played most this month.

## Extensions and online services

Feather starts with KuGou and remembers your last selection. Switching services or KuGou accounts pauses playback and downloads. Switching back restores your queue and position. Restart downloads manually. Each account on each service keeps its own search history, recent tracks and listening statistics.

Sign in to KuGou to access cloud playlists and your private music library. On the first upgrade, your existing queue, recent tracks and search history go to the selected KuGou account, or to the KuGou guest profile if no account is selected. Feather keeps the original records.

Scan the QR code with the NetEase Cloud Music app to see your own and saved playlists in the library. Play or queue tracks from NetEase search results, daily picks and playlists. Feather plays only tracks that NetEase makes available in full and never switches services automatically.

Once signed in, click the heart to add or remove a track from the built-in Liked Songs playlist. You can also save other people's playlists to your library or remove them. New playlists are private by default, with a public option when you create them. You can rename or delete playlists you create and add or remove tracks. Changes apply only to the current NetEase account.

The player shows line-by-line lyrics (LRC), word-by-word lyrics (YRC), translations and romanization when NetEase provides them. Each NetEase account remembers its preferred quality. Choose Standard (128 kbps), Extra high (320 kbps), Lossless or Hi-Res. The player displays the actual streaming quality.

The desktop client includes [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) and requires no separate server. Feather is an independent third-party client with no affiliation to either service.

**Extensions → Desktop Store** uses [MELUNE’s desktop catalog](https://github.com/HaydenXue/melune-plugins). Availability changes as the upstream catalog evolves. Feather checks plugin compatibility against the MELUNE 2.8.5 host API. Review the source and permissions before importing local extensions. See the [plugin specification](docs/PLUGIN_SPEC.md) for development details.

## Build from source

Install stable Rust, Node.js 22 or later, and pnpm. On macOS, install the Xcode Command Line Tools. On Windows, install Visual Studio’s Desktop development with C++ workload and the WebView2 Runtime. Clone the repository with its `server` submodule.

```sh
git clone --recurse-submodules https://github.com/Pankiller1/Feather.git
cd Feather
pnpm install --frozen-lockfile
npx @tauri-apps/cli@2 dev
```

Stop the development server and run the command for your platform from the repository root. Find the output under `src-tauri/target/release/bundle/`.

| Platform | Build command | Output |
| --- | --- | --- |
| macOS | `npx @tauri-apps/cli@2 build --bundles app,dmg --ci` | `macos/Feather.app`, `dmg/*.dmg` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `nsis/*-setup.exe` |

### Run the tests

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## Credits and license

Feather is based on [MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 by Hayden Xue and contributors. It retains the [GPL-3.0-only license](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for additional credits.

Download only music you have permission to save and follow the terms of the service you use. See also the [upstream “Strict Prohibition on Resale” notice](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.en.md).
