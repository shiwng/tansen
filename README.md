<div align="center">
  <img src="docs/media/tansen-lockup.png" alt="Tansen" width="560"/>

  # Tansen

  <p>A local-first music player for macOS, with an Apple Music layout and a native Rust audio engine.</p>

  <p>
    <a href="#screenshots">Screenshots</a> ·
    <a href="#how-it-works">How it works</a> ·
    <a href="#install">Install</a> ·
    <a href="#development">Development</a> ·
    <a href="#limitations">Limitations</a> ·
    <a href="#license">License</a>
  </p>
</div>

> [!IMPORTANT]
> Named after the musician Tansen. Not affiliated with, endorsed by, or connected to Apple, YouTube, or Google.

Your music stays on disk. Tansen indexes the folders you point it at, plays them through its own audio engine, and draws its panels with Liquid Glass that picks up the colour behind it. Catalogue streaming and radio are optional and off by default.

For anyone who wants the short version: folder in, music out, no account, no telemetry, no server.

## Screenshots

<img src="docs/media/home.png" alt="Home, with Recently Played and Made for You shelves" width="900"/>

Home. Recently played, made for you and favourite artists, all read from the local index.

<img src="docs/media/browse.png" alt="Browse Categories with the glass sidebar and player pill" width="900"/>

Browse Categories, with the sidebar and player pill floating over the page.

<img src="docs/media/player-lyrics.png" alt="Full-screen player with word-synced lyrics" width="900"/>

The full-screen player. Word-synced lyrics scroll against the artwork, and the backdrop is a drifting mesh built from the cover.

<img src="docs/media/radio.png" alt="Internet radio with featured and popular live stations" width="900"/>

Internet radio, if you turn it on. Stations come from the Radio Browser directory and are checked for a public host before playback.

<img src="docs/media/settings.png" alt="Settings, showing appearance, library and eleven languages" width="900"/>

Settings. Eleven languages, including Arabic with a right-to-left layout, plus the appearance and library controls.

### Demo

<div align="center">
  <img src="docs/media/demo.gif" alt="Tansen demo: search, playback and synced lyrics" width="720"/>

  [Full 40-second demo (MP4, 2560x1440, no audio)](docs/media/demo.mp4)
</div>

## What it does

**Library.** Point it at a folder and it scans in parallel, skips files it has already indexed, and writes in batches. Tags and embedded artwork come from the files themselves, so albums, artists, playlists and recently added all work offline.

**Playback.** A Rust engine built on rodio and Symphonia handles the audio: gapless transitions, ranged HTTP for remote tracks, ten-band EQ, crossfade, skip-silence, and exposure to macOS Now Playing and the media keys. Supported formats are MP3, FLAC, MP4/AAC, OGG/Vorbis, WAV, AIFF, WavPack and APE.

**Liquid Glass.** Every glass surface on screen is drawn by one WebGL2 shader that refracts a snapshot of what sits behind it, including the neighbouring colour along its rim. The loop only runs while something is moving, and falls back to plain CSS when WebGL2 is unavailable.

**Lyrics.** LRC, TTML, QRC and Enhanced LRC parse into line and word timings, and the full-screen player highlights each word as it is sung.

**Optional sources.** YouTube Music through a bundled local sidecar, Subsonic and OpenSubsonic servers, addon servers that speak a manifest and search contract, and Internet Radio. All of them are off until you enable one in Settings.

**Downloads, sign-in, import.** Offline downloads for Subsonic, addon and local files. Optional Google sign-in and Spotify playlist import. Credentials live in the macOS Keychain.

## How it works

Two diagrams, one question each.

**What happens when you press play.** The UI never touches audio. It sends a command, the engine resolves a source, and only state comes back over IPC.

```mermaid
sequenceDiagram
  participant UI as WebView (React)
  participant Shell as Tauri shell
  participant Engine as app-core engine
  participant Src as sources
  participant Pipe as playback pipeline
  participant DB as SQLite

  UI->>Shell: play a track
  Shell->>DB: load track row
  Engine->>Src: resolve the source for this track
  alt local file
    Src-->>Engine: path on disk
  else remote source
    Src->>Src: netguard checks scheme, host and resolved IP
    Src-->>Engine: ranged HTTP reader
  end
  Engine->>Pipe: prepare stream, apply DSP
  Pipe-->>Engine: frames played
  Engine-->>UI: playback_state event
```

**How the pieces fit.** The WebView is a view. Every long-lived decision lives in Rust, and SQLite is the only store.

```mermaid
flowchart TB
  UI["WebView<br/>React 19, TypeScript, Tailwind 4"]
  Shell["Tauri shell<br/>IPC commands, events, Keychain, Now Playing"]
  Engine["app-core<br/>engine state, queue rules, file watcher"]
  Pipe["playback<br/>rodio and Symphonia, SPSC ring, DSP"]
  Lib["library<br/>folder scanner, tags, artwork cache"]
  Src["sources<br/>registry, matcher, Subsonic, addons"]
  Side["Local sidecar<br/>loopback HTTP, per-launch token"]
  DB[("SQLite WAL<br/>persistence")]

  UI -->|commands and events| Shell
  Shell --> Engine
  Shell --> Lib
  Engine --> Pipe
  Engine --> Src
  Engine --> DB
  Lib --> DB
  Src --> Side
  Pipe --> Audio(("Audio device"))
  Side --> Net(("Internet"))
  Src -->|via netguard| Net
```

The six Rust crates are `app-core` (playback state and queue), `playback` (decode and DSP), `library` (scanning and tags), `persistence` (SQLite and migrations), `sources` (everything remote) and `netguard` (outbound URL, redirect and DNS checks). The full write-up, including the invariants each crate holds, is in [docs/architecture.md](docs/architecture.md), and [docs/feature-matrix.md](docs/feature-matrix.md) tracks the state of every feature.

## Install

macOS 11 or later on Apple Silicon.

The [latest release](https://github.com/shiwng/tansen/releases/latest) ships a DMG. Check the disk image against the published checksum first:

```bash
shasum -a 256 -c SHA256SUMS.txt
```

The build is unsigned and not notarized, so Gatekeeper will stop the first launch. Open System Settings, go to Privacy and Security, and choose Open Anyway. If you move the app to Applications you can clear the quarantine flag once instead:

```bash
xattr -cr /Applications/Tansen.app
```

That prompt is expected for an unsigned build. A checksum mismatch is not, so verify before you open it.

## Development

Requires Rust 1.90 or newer, Node 22 or newer, and pnpm 10.

```bash
pnpm install --dir apps/desktop
cd apps/desktop && pnpm tauri dev
```

Local playback works without Java. Packaging, and YouTube Music, need JDK 17 and the Android SDK, because the sidecar JAR and its trimmed JRE are built before the bundle:

```bash
./scripts/build-sidecar.sh
pnpm install --dir apps/desktop && pnpm --dir apps/desktop tauri build
```

Application data lives in `~/Library/Application Support/tansen`, in a SQLite database in WAL mode.

## Tests

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets
cargo test --workspace

pnpm --dir apps/desktop test
pnpm --dir apps/desktop build
```

Live provider suites stay out of the default run and need the sidecar JAR, Java and network access:

```bash
cargo test -p sources --test live_providers -- --ignored --nocapture
```

## Platforms

| Platform | Status |
|---|---|
| macOS, Apple Silicon | Supported and tested. This is the build that ships. |
| macOS, Intel | Not built or tested. |
| Windows | Not built or tested. Keychain storage is macOS only. |
| Linux | Not built or tested. Keychain storage is macOS only. |

## Limitations

- YouTube Music streaming is opt-in, anonymous, and around 128 kbps AAC. HLS and Opus/WebM are not decodable, so progressive streams are used instead.
- Playback speed and a sleep timer are not implemented. Audio quality changes apply to tracks resolved after the change.
- Queue entries are keyed by track ID. If the same track is queued twice, removing or moving one copy affects the first match.
- The released binary is Apple Silicon only, unsigned, and not notarized. Auto-update is not wired up.

## Security

- Credentials go to the macOS Keychain. SQLite, logs and frontend state never hold them.
- Every outbound URL, redirect and resolved IP passes through `crates/netguard`, and response bodies are size-bounded.
- The bundled sidecar listens on loopback only and requires a token generated at launch.
- No analytics, no crash reporting, no backend.

The methodology and the findings register are in [docs/security/](docs/security/).

## Contributing

Bug reports and feature requests use the templates in `.github/ISSUE_TEMPLATE/`. [CONTRIBUTING.md](CONTRIBUTING.md) covers the invariants, local setup and where to start. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

Tansen is licensed under the [GNU GPL v3 or later](LICENSE). Third-party notices are in [NOTICE](NOTICE). The name and the three-bar mark are this project's own.
