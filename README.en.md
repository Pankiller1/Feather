<p align="center">
  <img src="design/feather-air/line/Feather.png" width="96" alt="Feather">
</p>

<h1 align="center">Feather</h1>

<p align="center">A desktop player that leaves plenty of room for lyrics, vinyl and quiet listening.</p>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a></p>

<p align="center">
  <a href="https://github.com/Pankiller1/Feather/releases/latest"><img src="https://img.shields.io/github/v/release/Pankiller1/Feather?style=flat-square&label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Pankiller1/Feather?style=flat-square" alt="GPL-3.0"></a>
  <img src="https://img.shields.io/badge/macOS-12%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple" alt="macOS 12 or later on Apple silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?style=flat-square&logo=windows" alt="Windows x64">
</p>

Feather is a music player for macOS and Windows. It streams from KuGou and NetEase Cloud Music, and plays your local files too. It's built with Tauri and Vue, with the audio engine in Rust, so decoding, track transitions and output-device switching don't go through the browser.

<p align="center">
  <img src="docs/screenshots/feather/vinyl.jpg" width="100%" alt="Vinyl Stage">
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

## What's inside

### Lyrics take the lead

The immersive stage has eight layouts, and their names lean personal: Studio Split, Soft Glow, Vinyl Stage, Cover Gallery, Solo, Ink & Rouge, Musicman and Endless Rain. Reorder them however you like and keep only the ones you reach for in the quick menu.

Solo lights lyrics up word by word. Vinyl Stage sets them next to a spinning record. Endless Rain puts them on a rainy night street scene, with rain intensity and font size both adjustable. Translations and romanization show up alongside when available, timing can be nudged if lyrics run ahead or behind, and you can switch between word-by-word karaoke rendering and classic line highlighting.

When a line gets to you, the button at the top of the stage turns 1–4 chosen lyrics into a 1080p poster.

<p align="center">
  <img src="docs/screenshots/feather/covers.jpg" width="49%" alt="Cover Gallery">
  <img src="docs/screenshots/feather/ktv.jpg" width="49%" alt="Musicman karaoke">
</p>

### Musicman, where you actually sing

Hit Karaoke in Musicman and you get a two-track mix: separate sliders for vocals and backing track, so you can keep a little vocal to follow or go full accompaniment. Want to check the original singer at the chorus? Hold `V`. Let go and your mix comes back.

One detail took real work: some NetEase songs only have line-timed lyrics. Musicman searches KuGou by title and artist for word timings and checks the version; if it matches, both audio and lyrics switch over for the performance. When you leave karaoke, playback picks the original NetEase recording back up from the same position. You don't need a KuGou login for this.

### Two platforms, kept out of each other's way

You can stay signed in to both KuGou and NetEase Cloud Music and switch from the top of the sidebar, and Feather remembers your choice next launch. Switching away and back doesn't throw away your queue or your position in a song.

NetEase signs in with a QR code scanned by the NetEase app — no extra server to run. You get daily picks, private roam, new releases and listening history, song and playlist search, and full playlist management: create, rename, add and remove tracks, save other people's playlists, and like a song straight from its heart button. Quality goes from standard and high up to lossless and Hi-Res, and the player labels the quality you actually got. Both LRC and word-timed YRC lyrics are supported. One thing we deliberately kept stubborn: Feather only plays tracks your account can play in full. If a song is preview-only or unavailable, it won't quietly swap platforms on you.

KuGou adds the everyday browsing: daily recommendations, personal FM, charts and new releases. Personal FM has three moods — one based on your likes, "Indie Gems" for overlooked tracks, and "Chorus Preview", which drops you straight into the hook. Signed in to KuGou, Feather also tries to claim its daily listening VIP by default; KuGou decides the actual benefit, and you can switch **Automatically claim Kugou VIP** off in settings.

The home page has a couple of quiet touches. "Because you like" recommends songs adjacent to what you've had on repeat lately, with the reason shown under the heading. "Long time no see" pulls one favorite you haven't played in a long while and tells you how many days it's been.

### Not every song wants the whole screen

Click the title bar to swap the main window for an iPod mini player. Drag the wheel for volume, double-click the screen to switch between cover and spectrum, and long titles crawl by in a pixel font. It can stay pinned above other windows too.

Desktop lyrics float in their own borderless always-on-top window. Two lines, four color themes, draggable position — lock it and the mouse clicks right through, so it never gets in the way. On macOS you can go quieter still and just show lyrics in the menu bar. Closing the main window can leave Feather playing in the tray, with track controls in the tray menu.

Keyboard shortcuts cover the basics: Space for play/pause, arrows to seek, `Ctrl/⌘ + K` for search, `Ctrl/⌘ + D` for floating lyrics, `Ctrl/⌘ + L` to jump to the playing track. Every one of them can be rebound in settings. You can also decide whether double-clicking a song in a playlist replaces the queue or just slips that one song in.

### What your ears get

The audio chain streams through Rust, so FLAC, MP3 and OGG start playing while they load rather than waiting for the whole file.

Two things ruin listening: volume jumps between albums and hard cuts between tracks. Loudness normalization evens out album-to-album volume differences, and output gain compensation helps when you're on high-impedance headphones or a quiet recording. Transitions come in four flavors: smart rhythm, a soft crossfade, gapless for live albums and DJ sets, or off.

The ten-band equalizer ships with 12 presets — vocal, bass, classical, night and so on. KuGou's multi-track song effects can be toggled right there. Spatial effects work with the market presets or your own imported impulse-response files. You can switch output devices mid-song from the player bar when you move from headphones to speakers.

### Playlists, downloads, cloud disk and your NAS

Smart playlists are built from rules, and the built-in recipes are pretty human: "Old Favorites" finds likes you haven't heard in 90 days, "After Hours" picks what you usually play between 10 pm and 5 am, and "A Year Ago" pulls what you were playing this month last year. Every recipe can be edited, or you can write your own rules and ordering.

As playlists pile up, you can reorder, pin and hide items in the sidebar, and sort lists by when tracks were added or by title. Offline snapshots keep playlists available when the connection drops.

The **download manager** queues songs in batches from playlists or the current queue, at FLAC or 320 kbps, with 1–4 concurrent downloads, embedded covers, bilingual `.LRC` lyrics, folders per playlist, and a retry-with-fallback option when a source stalls. The **music cloud** page uploads local audio to KuGou's cloud drive, including whole folders with matching against existing tracks.

If you have a NAS or more than one computer at home: **LAN relay** finds other devices on your network so you can browse their queue, control playback and stream their lossless library. **Cross-network WebDAV sync** handles keeping data in sync across different networks. The extension store uses the [MELUNE catalog](https://github.com/HaydenXue/melune-plugins), where quite a few plugins focus on playlist import and library tools. If you want to write one, start with the [plugin specification](docs/PLUGIN_SPEC.md).

### Replay: how your listening year went

Feather keeps listening statistics on your machine and shapes them into monthly, quarterly and yearly Replay issues. Open the monthly issue and flip through it a page at a time — how many days you listened, which song you played the most, which track started the month — or export a poster and keep that. Statistics and preferences back up to JSON; login credentials are never part of the backup.

If you have two computers, they can pair with a code on the same network as long as both are signed in to the same KuGou account, and combine their Replay archives without copying files back and forth.

### AI is optional and off by default

In **Preferences → AI services** you can connect [OpenCode Go](https://opencode.ai/docs/console/go/) or any Chat Completions–compatible provider, enter an API key and test the connection. Then you can:

- **Ask for a mix** in plain words — "Pick 45 minutes of my favorites for a night drive" — and look at the preview before saving a playlist.
- Organize favorites, or rebuild a playlist from pasted text such as a list of song titles copied from a chat.
- Use the **stage director** to choreograph lighting and stage changes for a song, scrub to a point in time to check it, and keep the arrangement on this device.
- Read **yesterday's echoes** ("who do I listen to at night?") or generate a **music magazine** you can reread, with a cover you can export as PNG.

Keys and generated results are encrypted on this device. Testing and generating use your provider's quota and may cost money. Depending on the feature, your provider receives your request, candidate track details or listening summaries. The stage director only uses track info and lyric timings unless you explicitly allow lyric text.

### Local music

Drop audio files into the window and they play. Formats include FLAC, MP3, WAV, M4A, AAC, OGG, Opus, ALAC, and DSD in `.dsf` and `.dff`. Scan a folder and you can browse by tracks, favorites, albums, artists or folders, with covers filled in automatically and filtering by format. Album tracks are ordered by disc and track number, so they don't scramble.

### Appearance

Light, dark and system-following themes, accent color fixed or pulled from the current cover, and a soft ambient glow along the top of the window tinted by the album. Alongside the system default there are presets for fonts you already have installed — PingFang, Source Han Sans, HarmonyOS Sans and LXGW WenKai. Zoom the whole interface with `Ctrl/⌘` and plus or minus. The player bar comes with glass off, soft frosted glass or liquid glass — the refraction is quite pronounced, so pick frosted if it distracts you.

<details>
<summary>How things work and what leaves your machine</summary>

**How karaoke matches** — When NetEase only provides line timings, Musicman searches KuGou by title and artist for word timings and checks the recording. Starting karaoke switches both audio and lyrics to KuGou; leaving it resumes the original NetEase recording at the current position.

**What AI sees** — AI is off by default, and requests only happen when you test or generate. Depending on the feature, your provider receives your request, candidate track details, pasted text or listening summaries (up to 24 songs at a time). The stage director only sends lyric text if you separately opt in.

**Built-in services** — NetEase API access runs on the bundled [ncm-api-rs](https://github.com/linyisu/ncm-api-rs) inside the app, so no separate server is needed. NetEase login data is encrypted and stored separately on this machine and is never shared with KuGou's session. Feather is an independent third-party client with no affiliation to either service.

**Local first** — Play statistics, playlist caches, settings and AI results live on this device, kept separate per platform and account. Replay LAN sync transfers directly between your two computers.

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

After stopping the dev server, run the packaging command for your platform from the repository root. Once verified, the macOS build leaves only the newest `Feather.dmg` in the project root.

| Platform | Build command | Output |
| --- | --- | --- |
| macOS | `pnpm desktop:dmg` | `Feather.dmg`, `src-tauri/target/release/bundle/macos/Feather.app` |
| Windows x64 | `npx @tauri-apps/cli@2 build --bundles nsis --ci` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

Run the checks after making changes:

```sh
pnpm typecheck
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

</details>

## Credits and license

Feather is a desktop fork of [MELUNE](https://github.com/HaydenXue/puretone) 2.8.5 by Hayden Xue and contributors, licensed under [GPL-3.0-only](LICENSE). A good part of the glass surfaces, floating lyrics and audio engine builds on the original project, and we're grateful to its authors and the [third-party maintainers](THIRD_PARTY_NOTICES.md).

Follow the terms of the music services you use and only save music you have permission to keep. See also the upstream [“Strict Prohibition on Resale” notice](https://github.com/Pankiller1/puretone/blob/99330f9511210e582b6f26bc545c87c90fd3bd49/README.en.md).

If Feather fits into your listening routine, a star is appreciated — and bug reports or ideas are welcome in [Issues](https://github.com/Pankiller1/Feather/issues).
