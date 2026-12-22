# Toca la tecla 🎹

A piano practice web app for a 4-year-old. The key to play lights up on a screen keyboard and the app
**waits** until she presses it on the real piano (Casio Privia PX-770 over USB-MIDI). It's "the video,
but it waits for me". The full brief is in [CLAUDE.md](CLAUDE.md).

**Live:** https://marioney.github.io/EmiPiano/ · **Tests:** https://marioney.github.io/EmiPiano/tests/

## Using it

- **Android tablet/phone:** connect the piano with a USB A-B cable + OTG adapter, open the link in
  **Chrome**, allow MIDI, then *⋮ → Add to home screen / Install*. It then opens fullscreen and works offline.
- **Computer:** Chrome or Edge, piano over USB. Without a piano you can tap the screen keys or use the
  computer keyboard (`A S D F G H J K L ; '` = Do Re Mi Fa Sol La Si Do Re Mi Fa from middle C,
  `Z X C V B N M` = the octave below).
- **No cable? The microphone is on by default:** allow it when asked. Put the tablet near the piano,
  then play a key and check that its name appears next to *Oigo* in the adult settings. If it misses
  notes, raise the sensitivity; if it reacts to noise, lower it. It works with an acoustic piano too.
  When a piano is connected by cable, the mic is ignored.
- **A note was not counted?** Right after it happens, open the adult settings and press *Enviar lo que
  ha oído*: it shares the last minute of what the mic heard (levels, pitch, game events) as a text
  file, which can be replayed against `js/pitch.js` to see what went wrong.
- **iPad/iPhone:** no Web MIDI in any iOS browser, so use the microphone or touch the screen.
- **Adult settings:** hold the ⚙ on the home screen for 2 seconds. It shows MIDI status, Escuchar
  tempo, whether long notes must be held, hint delay, microphone and reset stars.

## Files

| Path | What |
| --- | --- |
| `index.html`, `css/app.css` | Screens: song cards, play view, star screen, adult panel |
| `js/logic.js` | Pure game logic (wait mode, anti-mash, long-note hold, hint, Escuchar timeline). No DOM |
| `js/app.js` | Drawing, MIDI/touch/keyboard input, Escuchar playback, settings, stars |
| `js/pitch.js`, `js/mic.js` | Microphone mode: pitch detection (McLeod method) and a tracker that turns sound into note-on/off |
| `js/synth.js` | Web Audio piano sound, ported from `reference/make_video.py` |
| `data/songs.json` | The 8 songs (card order and difficulty live in `CATALOG` in `logic.js`) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline install. **Bump `VERSION` in `sw.js` and `APP_VERSION` in `js/app.js` on every deploy** (shown in the adult panel) |
| `tests/` | Logic tests: open `tests/index.html` in a browser, or `node tests/run-node.mjs` |

## Run locally

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765. Web MIDI is allowed on localhost. The service worker is skipped on
localhost so edits show up straight away.

## Android app (APK)

**Download:** https://marioney.github.io/EmiPiano/download/TocaLaTecla.apk. Open it on the tablet
and allow "install unknown apps" for the browser when Android asks. **To update**, download it again
from the same link and open it: Android offers *Update* and keeps the stars and settings.

`android-app/` is a small native wrapper with the web app inside it, so it works fully offline:
- Android's WebView has no Web MIDI, so `MainActivity.java` reads USB MIDI with `android.media.midi`
  and passes the notes to the page (`window.__nativeMidi`). The same game code runs as on the web.
- It asks Android for the microphone permission when the mic option is turned on.
- The song list follows the phone's orientation and keeps the system bars (easy to leave the app); a song opens full screen in landscape. The screen stays on; the back button goes from a song to the song list.

Build it (no Gradle), then copy it to `download/` to publish. With Docker, nothing else is needed:
the first run builds an image with the JDK and Android SDK (`android-app/Dockerfile`):

```bash
android-app/docker-build.sh && cp android-app/build/TocaLaTecla.apk download/
```

With the Android SDK and a JDK installed locally, `android-app/build.sh` does the same without Docker.

The signing key `android-app/emipiano.keystore` and its password in `android-app/keystore.properties`
stay out of git. **Back them up**: Android only installs an update over the old app if it is signed
with the same key, so the build stops if they are missing. `NEW_KEY=1` creates a new pair, only for
a fresh start (installed apps then have to be uninstalled first).

## License

The code and the app are released under the [MIT License](LICENSE). The eight songs in
`data/songs.json` are traditional melodies in the public domain; only their transcription and the
app around them are covered by the license.
