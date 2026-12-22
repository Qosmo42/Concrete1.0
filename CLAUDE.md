# Toca la tecla

Piano practice app for a 4-year-old who can't read yet. The key to play lights up on a screen
keyboard and the app **waits** until she plays it on the real piano, then moves on. She sets the
pace, not the music. It should feel like her videos (`reference/screens/`), "but it waits for me".

- UI in Spanish; note names in solfège (Do, Re, Mi, Fa, Sol, La, Si).
- Plain HTML/CSS/JS ES modules, no framework, no build step, no backend.
- Published on GitHub Pages (HTTPS, needed for Web MIDI) and as an Android APK.

## Hardware and inputs

- Piano: Casio Privia PX-770, USB-MIDI over USB-B (no Bluetooth). To a tablet: A-B cable + OTG adapter.
- **MIDI**: Web MIDI in Chrome/Edge. In the APK, Android's WebView has no Web MIDI, so
  `android-app/.../MainActivity.java` reads USB MIDI natively and calls `window.__nativeMidi`.
- **Microphone** (on by default, for when there is no cable; also works with an acoustic piano):
  `js/pitch.js` (McLeod pitch detection + `MicTracker` that emits note-on/off) and `js/mic.js`.
  Only the expected note counts (`matchExpected`, optionally octave-tolerant). Ignored when MIDI is connected.
- **Touch** on the screen keys, and the **computer keyboard** (`A S D F…` from middle C) for testing.
- iOS has no Web MIDI: only mic or touch.

## Game rules (`js/logic.js`, pure, no DOM)

- Wrong notes are ignored: no red, no error sound, only a brief light-grey flash.
- Anti-mash: several distinct notes within 150 ms never count, even if one is right.
- Long notes (`beats >= 1.5`) must be held 1 s (adjustable, can be turned off); the key fills up and
  shows "1, 2". Releasing early just retries.
- Hint: the right key blinks softly after 4 s without progress.
- End: one big star (respect `prefers-reduced-motion`). No scores or percentages.
- Escuchar: plays the song with the Web Audio synth (`js/synth.js`) while keys light up.
  Normal beat = 60/bpm s; slow = × 1.5.

## Design rules

- Big targets (≥ 64 px in her views), few words, pictures instead of text where possible.
- Fixed colors: orange `#FF8A1F` right hand, blue `#2E86FF` left hand, background `#16141A`.
- Keyboard seen from above as in the videos: note names and a colored dot on the keys the song
  uses, black keys drawn but unused, "Do central" mark.
- Notes in the phrase row: short = filled circle, long = empty circle that fills while held.
- Home: the songs drawn as one piano octave, one key per song with a picture, difficulty dots, hands
  and stars (localStorage). Home follows the device orientation; a song opens in landscape.
- Adult panel: hold the gear for 2 s. MIDI status, mic settings and "send what it heard",
  tempo, hold time, hint delay, reset stars, app version.

## Songs: `data/songs.json`

Eight public-domain songs, already verified. Each: `{id, title, sub, bpm, split, low, high, count, lines}`.
`lines` are phrases of `[midi, beats]` notes (60 = middle C). Notes below `split` are left hand.
`low`/`high` = keyboard range. `count` = count-in beats (3 for `paz`). Never two notes at once.
Card order, hands and difficulty are in `CATALOG` (`js/logic.js`), not the JSON order:
navidad, maria, granja, estrellita, alegria, mundo, paz, pollitos.

## Testing

- `node tests/run-node.mjs` (or open `tests/index.html`). Covers game logic and mic tracking, including
  replays of real mic recordings in `tests/fixtures/`. Run them after any logic or pitch change.
- Local: `python3 -m http.server 8765` (the service worker is skipped on localhost).

## Releasing

- Bump `VERSION` in `sw.js` **and** `APP_VERSION` in `js/app.js` (same value) on every deploy.
  New files the app needs go into `ASSETS` in `sw.js`.
- APK: `android-app/docker-build.sh && cp android-app/build/TocaLaTecla.apk download/` (SDK and JDK
  in a Docker image, `android-app/Dockerfile`; `android-app/build.sh` runs directly if the SDK is
  installed). The signing key (`android-app/emipiano.keystore`, `keystore.properties`) is not in git
  and must never be lost; the build refuses to run without it (`NEW_KEY=1` makes a new one, which
  cannot update installed apps).
- Don't break the APK wrapper: it relies on `window.EmiNative` and `window.__nativeMidi`.

## Not planned yet

Rhythm mode (the music doesn't wait); Google Play release.
