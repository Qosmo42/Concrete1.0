# Little Pause

React + Vite version of the original cozy journal. Styling is preserved in style.css.

## Run

```sh
npm install
npm run dev
```

Open the local URL Vite prints. Keep the same hostname and port to keep access to your browser-local entries.

## Production

```sh
npm run build
npm run preview
```

Deploy the generated dist directory to a static host.

## Code

- src/App.jsx: page, tabs and mood check-in
- src/useJournal.js: daily entries and localStorage
- src/ScribblePad.jsx: pointer drawing, undo and PNG export
- src/BreathingDialog.jsx: breathing timer and native dialog
- style.css: original responsive pastel design

Entries use the original little-pause-YYYY-MM-DD storage keys. No account or cloud sync. Clearing browser storage removes entries. Drawings are temporary unless exported.

Browser storage belongs to an origin. Entries written by opening the old HTML file directly do not automatically appear at localhost. legacy.html and app.js retain the original static app, but file-URL storage access varies by browser and path. If necessary, temporarily restore legacy.html as index.html at its original path to access old entries, then copy them into React. Do not clear browser data during migration.

Google Fonts requires internet; fallback fonts work offline.
