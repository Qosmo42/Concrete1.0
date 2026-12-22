# MusicFlow

MusicFlow is a 100% client-side, offline-first local music player built with React, TypeScript, Vite, Tailwind CSS, Zustand, HTML5 Audio + Web Audio API, `music-metadata-browser`, and IndexedDB (`localforage`).

## Running Locally

### Development
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### Production Build & Type Check
```bash
npm run lint
npm run build
npm run preview
```

### Unit Tests
```bash
npx --yes tsx --test src/lib/formatters.test.ts
```

## How to Use

1. **Import Local Music**: Click **Add Music** in the top bar to pick individual audio files (`.mp3`, `.wav`, `.flac`, `.m4a`, `.aac`, `.ogg`, `.opus`) or scan an entire folder (`webkitdirectory`). You can also drag and drop audio files directly onto the library window, or click **Load Sample Tracks** in an empty library to test offline playback right away.
2. **Play & Control**: Click any track to start playing. Use the bottom player bar to play, pause, stop, scrub the seek bar, toggle shuffle, cycle repeat modes (`off`, `all`, `one`), mute, or adjust volume.
3. **Now Playing & Lyrics**: Click the album artwork in the bottom player bar to expand the **Now Playing** screen. Switch between the **Up Next** queue and the **Lyrics** tab, where you can import local `.lrc` (time-synced) or `.txt` files and click any timestamped line to seek.
4. **Equalizer & Sleep Timer**: Open the **5-Band Equalizer** (`60 Hz`, `230 Hz`, `910 Hz`, `3.6 kHz`, `14 kHz`) from the player bar or Settings to apply presets (`Flat`, `Rock`, `Pop`, `Jazz`, `Bass Boost`) or fine-tune each band. Set a **Sleep Timer** (`15`, `30`, or `60` minutes) from the player bar or Settings.
5. **Playlists & Backups**: Create, rename, and delete playlists in the sidebar. Add tracks with the `+` playlist button on any row, and reorder tracks inside a playlist using drag-and-drop or the up/down arrows. Export or import library metadata, favorites, playlists, and lyrics as JSON from **Settings**.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` | Play / Pause |
| `←` / `→` | Seek backward / forward 5 seconds |
| `↑` / `↓` | Increase / decrease volume by 5% |
| `N` | Next track |
| `P` | Previous track |
| `/` | Focus the search bar |

## Known Browser Limitations

- **IndexedDB Storage Quota**: Audio files are stored as binary `Blob`s (never base64) in IndexedDB so your library survives reloads offline. Browser storage quotas vary by device and available disk space; very large FLAC libraries may eventually hit the browser's per-origin quota.
- **Folder Scanning (`webkitdirectory`)**: Folder selection is supported in Chromium-based browsers, Firefox, and Safari on desktop. Some mobile browsers only support multi-file selection.
- **Codec Support**: Formats like `.flac`, `.opus`, and `.aac` depend on native decoding support in the user's browser. Unsupported or corrupt files are skipped automatically with a toast notification.
- **JSON Backup Scope**: JSON export/import saves track metadata, favorites, playlists, recently played history, and `.lrc` lyrics without embedding multi-megabyte binary audio files. Re-import your audio files on another device and import the JSON backup to reconnect playlists automatically by filename.
