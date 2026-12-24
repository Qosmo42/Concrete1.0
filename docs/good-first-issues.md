# Good first issues

Ready-to-post issues for the start of the project. Each one is small, needs no knowledge of the core, and has a clear "done when".
Post them on GitHub with the label `good first issue` (and `effect` for effects).

---

## 1. Effect: Starfield

Stars fly towards the viewer from the center. Speed follows `frame.volume`; on `frame.beat` the stars stretch into short lines for a moment.

**Done when:** `effects/starfield.js` exists, has a "Stars" (range) and "Speed" (range) setting and `npm test` passes.

## 2. Effect: Spectrum mountains

The spectrum drawn as filled mountain ridges. Every frame the old ridges move up a little and get darker, so it looks like a landscape that scrolls (a "spectrogram" in 3D look, drawn in 2D).

**Done when:** `effects/mountains.js` keeps the last ~40 spectra in `frame.state` and draws them back to front.

## 3. Effect: Pixel grid

The screen is a grid of squares. Each column is one spectrum band; a square lights up when the band is loud enough, like an old LED equalizer. A "Columns" setting picks the number of columns.

**Done when:** `effects/led-grid.js` exists, uses only theme colors and passes `npm test`.

## 4. Color themes: 3 new palettes

Add three themes to `src/core/palette.js`. Each theme has two calm colors (background, primary), a softer `secondary` and exactly one loud `accent`. Check that the primary color is readable on the background (contrast ratio 4.5 or more, e.g. with https://webaim.org/resources/contrastchecker/).

**Done when:** the themes appear in the "Colors" list and every effect looks good with them (screenshot in the PR).

## 5. Fullscreen with F

Pressing `F` (or double-clicking the visual) switches fullscreen on and off, using the [Fullscreen API](https://developer.mozilla.org/docs/Web/API/Fullscreen_API). In fullscreen, the panel hides itself.

**Done when:** it works in the desktop app and in Chrome; the key is listed in the README.

## 6. FPS counter

A small frame-rate display in a corner (mono font), switched on and off with a "Show FPS" checkbox in the panel. The loop already measures it: `loop.fps` in `src/core/loop.js`.

**Done when:** the checkbox is saved in the settings like the other options.

## 7. Keyboard shortcuts for effects

Arrow left / right (or number keys 1–9) switch to the previous / next effect. Shortcuts must not fire while the user is typing in a field. See the existing `H` key in `src/main.js`.

**Done when:** it works, and the README has a short "Keyboard" table.

## 8. Effect setting: "random" button

A small "Shuffle" button under the effect settings that sets every setting of the current effect to a random allowed value (respecting `min`, `max`, `step` and `options`). Great for discovering looks.

**Done when:** the button works for all four setting types and the values are saved.

## 9. Effect: Lyrics-free "Word pulse"

Shows a big word in the center (a setting of type `select` with a few words, or a text field) that scales with the bass and flips to the accent color on every beat. Good for parties and streams.

**Done when:** `effects/word-pulse.js` exists and the text stays inside the screen at every window size.

## 10. Docs: GIF for the README

Record a short (5–10 s) GIF of the app cycling through the effects with the demo signal, max. 5 MB, and add it to the top of the README. Tools: [ScreenToGif](https://www.screentogif.com/) (Windows), [Kap](https://getkap.co/) (macOS) or [Peek](https://github.com/phw/peek) (Linux).

**Done when:** the GIF is in `docs/` and shows up at the top of the README.


> The live list is on GitHub: https://github.com/clean09/loopscope/labels/good%20first%20issue (issues 11–15 were added there later; issue 10 is now about making the GIF smaller).
