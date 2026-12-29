# Audio Web Player

Static HTML5 web player for GitHub Pages supporting MP3 playlists, local audio files, live Radio streams (including HLS `.m3u8`), and Podcast RSS feeds.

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
    catalog.json      # Public Radio & Podcast catalog (Music / Knowledge, EN / TH)
    catalog.js        # Auto-generated mirror for file:// playback
  mp3/
    .gitkeep
    playlist.json     # Auto-generated from mp3/
    playlist.js       # Auto-generated mirror for file:// playback
```

## Sources

- **MP3**: Tracks scanned from `mp3/` (supports subfolders and `Artist - Title` filenames).
- **Local**: Multi-file picker, folder picker, and drag-and-drop (direct in-browser playback).
- **Radio**: Curated public streams (`Music`, `Knowledge`, `EN`, `TH`) plus custom stream links saved in `localStorage`. Supports MP3/AAC and HLS (`.m3u8`) via `hls.js`.
- **Podcast**: Curated RSS feeds (`Music`, `Knowledge`, `EN`, `TH`) plus custom RSS or direct audio URLs saved in `localStorage`. Clicking a show opens its episode list and plays immediately.

## Build & Upload (Antigravity Source Control)

1. Drop audio files (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, `.aac`, `.opus`) into `mp3/`.
2. Run `publish.bat` (or `powershell -NoProfile -ExecutionPolicy Bypass -File .\publish.ps1`) to regenerate `mp3/playlist.json`, `mp3/playlist.js`, and `data/catalog.js`.
3. Stage, commit, and push using **Antigravity Source Control**.
4. In GitHub repository settings, enable **Pages -> Deploy from a branch -> `main` / `(root)`**.

Optional CLI push: `.\publish.ps1 -Push -RepoUrl "https://github.com/OWNER/REPO.git"`.

## Shortcuts

`Space` Play/Pause | `Left`/`Right` Seek 5s | `Up`/`Down` Volume | `N`/`P` Next/Prev | `L` Loop | `S`/`R` Shuffle | `M` Mute
