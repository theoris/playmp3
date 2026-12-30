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
    catalog.json      # Public Radio (82 stations, 15 languages) & Podcast (19 RSS feeds)
    catalog.js        # Auto-generated mirror for instant hydration & file://
  functions/
    api/
      nowplaying.js   # Cloudflare Pages Function reading live ICY StreamTitle metadata
  mp3/
    .gitkeep
    playlist.json     # Auto-generated from mp3/
    playlist.js       # Auto-generated mirror for instant hydration & file://
```

## Features

- **Main Player**: Centered player deck with Play/Pause, Prev, Next, Stop, Seek, Volume/Mute, Loop (`Off` / `All` / `One`), Shuffle, Favorite heart toggle, live album artwork & album/year metadata, stream quality chip, toggleable Lyrics panel (`LRCLIB` + Google/Genius/YouTube search fallback links), and quick launchers (`MP3`, `Radio`, `Podcast`, `Love`, `History`).
- **Collapsible Sidebar**: Slide-over library drawer closed by default. Tabs:
  - **MP3**: Sub-tabs for **GitHub** (`mp3/` repository tracks) and **Local** (multi-file picker, folder picker, and drag-and-drop).
  - **Radio**: 82 public stations across `EN`, `TH`, `JP`, `ZH`, `ES`, `FR`, `RU`, `AR`, `KR`, `LA`, `MM`, `VN`, `TR`, `MN`, `IN` (`Music`, `Knowledge`) with full-name hover tooltips on language codes, plus `+ Add Radio` custom streams saved in `localStorage`. Supports MP3/AAC, HLS (`.m3u8`) via `hls.js`, and live Now Playing song metadata via `/api/nowplaying` (with browser ICY and HLS ID3 fallbacks).
  - **Podcast**: 19 CORS-enabled RSS feeds (`EN`, `TH`) plus `+ Add Podcast` custom RSS or direct audio URLs. Clicking a show opens its episode list and plays immediately.
  - **Love**: Favorites list with type filters (`All`, `MP3`, `Radio`, `Podcast`, `Local`). Non-local favorites persist in `localStorage`.
  - **History**: Recently played radio songs with timestamp, station name, album/year, YouTube search link, and Lyrics lookup, persisted in `localStorage`.
  - **Item Actions**: Every row supports Favorite (`heart`), Edit/Inspect Name & URL (`pencil`, with URL copy), and Remove (`x`), persisted in `localStorage` with a `Reset` button to restore modified/removed catalog items.
- **12 Skins / Templates**: `Midnight Studio`, `Retro Winamp`, `Warm Vinyl`, `Neon Cyberpunk`, `Nordic Light`, `Sakura Blossom`, `Matcha Zen`, `Synthwave Sunset`, `Deep Ocean`, `Studio Mono`, `Amber CRT`, and `Obsidian Gold`.

## Build & Upload (Source Control)

1. Drop audio files (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, `.aac`, `.opus`) into `mp3/`.
2. Run `publish.bat` (or `powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1`) to regenerate `mp3/playlist.json`, `mp3/playlist.js`, `data/catalog.js`, and bump `?v=` cache-busting versions in `index.html`.
3. Stage, commit, and push via **Antigravity Source Control**.

Optional CLI push: `.\publish.ps1 -Push -RepoUrl "https://github.com/OWNER/REPO.git"`.

## Shortcuts

`Space` Play/Pause | `Left`/`Right` Seek 5s | `Up`/`Down` Volume | `N`/`P` Next/Prev | `L` Loop | `S`/`R` Shuffle | `M` Mute | `Esc` Close drawer/modal
