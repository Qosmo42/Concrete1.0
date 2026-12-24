# Contributing to loopscope

Thanks for helping! The easiest and most welcome contribution is **a new effect**. An effect is one JavaScript file. You don't need to touch anything else, and you don't need to know anything about audio.

Never made a pull request before? That's fine. Pick an issue labeled [`good first issue`](../../issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22), say "I'd like to do this" in a comment, and follow the steps below.

## So fügst du einen neuen Effekt hinzu / How to add a new effect

**1. Get the code and start the app**

You need [Node.js](https://nodejs.org/) 20 or newer and [Git](https://git-scm.com/). Click **Fork** at the top of the [repository page](https://github.com/clean09/loopscope) to get your own copy, then:

```bash
git clone https://github.com/<your-name>/loopscope.git   # your fork
cd loopscope
npm install
npm run web          # works on Windows, macOS and Linux
```

Open the address it prints (http://127.0.0.1:5173) and click **Try the demo signal**. You now see the visualizer without needing any music.
On Windows, `npm start` opens the desktop app, which reacts to everything your PC plays.

If `npm install` prints a warning about "install scripts", you can ignore it. It only concerns the tool that builds the Windows download.

**2. Create your effect file**

```bash
npm run new-effect lava-lamp
```

This copies [`effects/_template.js`](effects/_template.js) to `effects/lava-lamp.js`. Your effect is already in the app's list. To open it directly with the demo beat, go to http://127.0.0.1:5173/?source=demo&effect=lava-lamp

**3. Draw**

Open `effects/lava-lamp.js` and change `draw()`. Every time you save, the app reloads your effect. You don't need to restart anything.

```js
export default {
  name: "Lava Lamp",
  author: "your-github-name",
  description: "Blobs that grow with the bass.",
  settings: {
    size: { type: "range", label: "Size", min: 0.2, max: 2, step: 0.1, default: 1 },
  },
  draw(ctx, frame) {
    const r = 40 + frame.bass * 200 * frame.settings.size;
    ctx.fillStyle = frame.color("accent");
    ctx.beginPath();
    ctx.arc(frame.width / 2, frame.height / 2, r, 0, Math.PI * 2);
    ctx.fill();
  },
};
```

**4. Check it**

```bash
npm test
```

The test loads every effect, checks its settings and draws 120 frames. If something is wrong, it tells you which file and what to fix.

**5. Open a pull request**

Commit only your new file, push it to your fork and open a pull request:

```bash
git checkout -b lava-lamp
git add effects/lava-lamp.js
git commit -m "Add Lava Lamp effect"
git push -u origin lava-lamp
```

GitHub then shows a **Compare & pull request** button on your fork. In the description, write `Closes #<issue number>` if you worked on an issue. A short screen recording or screenshot is great, but not required. You'll get an answer within a day or two, and help if anything needs changing.

That's it.

## What your effect gets every frame

All levels are numbers from **0 to 1** and already adjusted to the loudness of the source, so a quiet video and a loud club track both fill the range.

| Field | What it is |
| --- | --- |
| `frame.width`, `frame.height` | Canvas size in CSS pixels |
| `frame.time`, `frame.dt` | Seconds since start, seconds since the last frame |
| `frame.spectrum` | 64 numbers from bass (index 0) to treble (index 63) |
| `frame.waveform` | The raw sound wave, numbers from -1 to 1 |
| `frame.bass`, `frame.mid`, `frame.treble` | Energy in the low, middle and high range |
| `frame.volume` | Overall loudness |
| `frame.beat` | `true` in the one frame a beat hits |
| `frame.beatStrength` | How strong that beat was |
| `frame.beatPulse` | 1 on a beat, then fades back to 0. Good for flashes |
| `frame.bpm` | Estimated tempo, 0 while unknown |
| `frame.colors` | `{ background, primary, secondary, accent }` of the chosen color theme |
| `frame.color(name, alpha)` | Same colors as `rgba()` strings, e.g. `frame.color("accent", 0.5)` |
| `frame.settings` | Current values of your settings |
| `frame.state` | An empty object that is kept between frames. Store your own things here |

## Optional parts of an effect

| Field | What it does |
| --- | --- |
| `fade` | `0` (default) draws on a clean canvas each frame. Up to `0.99` keeps a trail of older frames |
| `setup(ctx, frame)` | Runs once when the effect starts and when the window size changes |
| `settings` | Controls in the side panel. Types: `range` (min, max, step), `toggle`, `color` (`"#rrggbb"`), `select` (options) |

Please use the theme colors (`frame.color(...)`) instead of fixed colors, so your effect fits every theme. Fixed colors are fine as a `color` setting.

## Shader effects (WebGL)

If you know GLSL, an effect can be a fragment shader instead of canvas code. Set `type: "shader"` and put the code in `fragment`. See [`effects/glow-orb.js`](effects/glow-orb.js).

Most built-in shader effects are "classic" shaders ported from an older visualizer. Their inputs are described in [docs/classic-shaders.md](docs/classic-shaders.md).

Your shader gets `uv` (0..1), `resolution`, `time`, `bass`, `mid`, `treble`, `volume`, `beat`, `bpm`, the theme colors `background`, `primary`, `secondary` and `accent` (as `vec3`), the last frame as `previous`, and the helpers `spectrumAt(x)`, `waveAt(x)`, `hash()`, `noise()` and `fbm()`. Every setting becomes a uniform with the same name. Error messages show line numbers of your own code.

## Other contributions

* **Color themes:** add an entry to [`src/core/palette.js`](src/core/palette.js).
* **Bugs and ideas:** open an issue. For bugs, write which system you use and what you expected.
* **Core changes** (audio, beat detection, panel): please open an issue first, so we can agree on the idea before you spend time on it.

## Rules

* Be kind. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
* One effect or one fix per pull request.
* No new npm packages for effects. Effects use plain JavaScript and the Canvas or WebGL API.
* Never commit keys, tokens or passwords. The app needs none.
* Effects must not flash the whole screen more than 3 times per second. Some people get seizures from fast flashing.
