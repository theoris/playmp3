# Audio Web Player

Static HTML5 web player for GitHub Pages and Cloudflare Pages featuring a centered hero player, collapsible library sidebar, universal Favorites (`Love`), 12 switchable skins, MP3 (`GitHub` / `Local`), live Radio streams (including HLS `.m3u8`), and Podcast RSS feeds.

## Structure

```text
App33_player/
  index.html
  style.css
  app.js
  publish.ps1
  publish.bat
  .nojekyll
  .gitignore
  data/
    catalog.json      # Public Radio (52 stations, 8 languages) & Podcast (19 RSS feeds)
    catalog.js        # Auto-generated mirror for instant hydration & file://
  mp3/
    .gitkeep
    playlist.json     # Auto-generated from mp3/
    playlist.js       # Auto-generated mirror for instant hydration & file://
```

## Features

- **Main Player**: Centered player deck with Play/Pause, Prev, Next, Stop, Seek, Volume/Mute, Loop (`Off` / `All` / `One`), Shuffle, Favorite heart toggle, and quick launchers (`MP3`, `Radio`, `Podcast`, `Love`).
- **Collapsible Sidebar**: Slide-over library drawer closed by default. Tabs:
  - **MP3**: Sub-tabs for **GitHub** (`mp3/` repository tracks) and **Local** (multi-file picker, folder picker, and drag-and-drop).
  - **Radio**: 52 public stations across `EN`, `TH`, `JP`, `ZH`, `ES`, `FR`, `RU`, `AR` (`Music`, `Knowledge`) plus `+ Add Radio` custom streams saved in `localStorage`. Supports MP3/AAC and HLS (`.m3u8`) via `hls.js`.
  - **Podcast**: 19 CORS-enabled RSS feeds (`EN`, `TH`) plus `+ Add Podcast` custom RSS or direct audio URLs. Clicking a show opens its episode list and plays immediately.
  - **Love**: Favorites list with type filters (`All`, `MP3`, `Radio`, `Podcast`, `Local`). Non-local favorites persist in `localStorage`.
- **12 Skins / Templates**: `Midnight Studio`, `Retro Winamp`, `Warm Vinyl`, `Neon Cyberpunk`, `Nordic Light`, `Sakura Blossom`, `Matcha Zen`, `Synthwave Sunset`, `Deep Ocean`, `Studio Mono`, `Amber CRT`, and `Obsidian Gold`.

## Build & Upload (Source Control)

1. Drop audio files (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, `.aac`, `.opus`) into `mp3/`.
2. Run `publish.bat` (or `powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1`) to regenerate `mp3/playlist.json`, `mp3/playlist.js`, `data/catalog.js`, and bump `?v=` cache-busting versions in `index.html`.
3. Stage, commit, and push via **Antigravity Source Control**.

Optional CLI push: `.\publish.ps1 -Push -RepoUrl "https://github.com/OWNER/REPO.git"`.

## Shortcuts

`Space` Play/Pause | `Left`/`Right` Seek 5s | `Up`/`Down` Volume | `N`/`P` Next/Prev | `L` Loop | `S`/`R` Shuffle | `M` Mute | `Esc` Close drawer/modal
