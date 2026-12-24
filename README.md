# loopscope

**Visuals for whatever your computer is playing.** Spotify, YouTube, FL Studio or a game: loopscope listens to your system audio and turns it into live visuals. Every effect is one small JavaScript file, so adding your own takes minutes.

**[▶ Try it in your browser](https://clean09.github.io/loopscope/?source=demo)** · **[⬇ Download for Windows](https://github.com/clean09/loopscope/releases/latest)** · **[✚ Add an effect](CONTRIBUTING.md)**

![A tour through seven loopscope effects reacting to a beat](docs/demo.gif)

![The loopscope deck: LCD with BPM and a pixel analyzer, effect list and settings](docs/ui-deck.png)

## Contribute in 5 minutes

1. Open the [online demo](https://clean09.github.io/loopscope/?source=demo) to see what an effect looks like.
2. Fork and clone the repo, then run `npm install` and `npm run web`.
3. Run `npm run new-effect my-effect`. Your effect is now in the app, and it updates every time you save.
4. Change `draw()` in `effects/my-effect.js`, run `npm test`, and open a pull request.

Need an idea? Pick one of the [good first issues](https://github.com/clean09/loopscope/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). The [step-by-step guide](CONTRIBUTING.md) explains everything, also if it's your first pull request ever.

## Features

- **Works with any source.** On Windows, the desktop app captures the system audio (WASAPI loopback). Nothing is recorded or saved.
- **Or play your own music.** Choose a folder of MP3, M4A, OGG, WAV or FLAC files, and loopscope plays it with a small player (previous / next / shuffle, Space to pause).
- **More than 20 effects:** Lava, Rain on Glass, Fire, Ember Waves, Neon Tubes, Laser Grid, Star Swirl, Light Storm, Horizon, Neon Tunnel, Ring Scope, Spectrum, Mosaic and others.
- **Real-time analysis.** Gives you a 64-band spectrum, bass/mid/treble, volume, beat detection and a BPM estimate. Auto gain makes quiet and loud sources look equally alive.
- **Effects are single files.** Drop a `.js` file into [`effects/`](effects/) and it shows up in the app, no registration needed. It reloads live while you edit.
- **Canvas 2D or WebGL.** Write effects with the normal Canvas API, or as a GLSL fragment shader.
- **Settings without code.** Each effect declares its sliders, toggles, colors and choices, and the panel builds itself. Color themes and sensitivity are included. Your choices are saved to `settings.json`.
- **Demo signal.** A built-in beat to test with, so you can write effects without playing music, on any operating system.
- **Mistakes don't crash the app.** A broken effect is marked in the list with its error message, and `npm test` checks every effect.

## Install

**Just want to use it?** Download `loopscope-portable.exe` from the [latest release](https://github.com/clean09/loopscope/releases/latest) and run it. No installation is needed. Windows may warn you once because the app is not signed: click "More info" and then "Run anyway".

**Want to change it or add effects?** Set it up from source in 3 steps. You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone https://github.com/clean09/loopscope.git && cd loopscope
npm install
npm start
```

`npm start` opens the desktop app. Click **Start with system audio** and play something, or click **Play a music folder**.

**macOS / Linux:** run `npm run web` and open http://127.0.0.1:5173 in Chrome, Edge or Firefox. You can choose between three sound sources:

- **Demo signal:** the built-in beat.
- **Input device:** on Linux, the input called "Monitor of …" is your system audio.
- **System audio:** in Chrome, share a tab and tick "Share tab audio".

Press **H** to hide or show the panel.

## Write your own effect

```bash
npm run new-effect my-effect     # creates effects/my-effect.js from the template
```

```js
export default {
  name: "My effect",
  settings: { size: { type: "range", min: 0.2, max: 2, default: 1 } },
  draw(ctx, frame) {
    const r = 40 + frame.bass * 200 * frame.settings.size;
    ctx.fillStyle = frame.color("accent", 0.5 + frame.beatPulse * 0.5);
    ctx.beginPath();
    ctx.arc(frame.width / 2, frame.height / 2, r, 0, Math.PI * 2);
    ctx.fill();
  },
};
```

The step-by-step guide and the full list of what `frame` contains are in **[CONTRIBUTING.md](CONTRIBUTING.md)**. New effects are the best first pull request.

## How it works

```
system audio ─▶ src/core/audio-source.js   capture (loopback, input or demo)
             ─▶ src/core/analyzer.js       FFT ▶ spectrum, bass/mid/treble, volume, auto gain
             ─▶ src/core/beat.js           beats + BPM
             ─▶ src/core/loop.js           builds `frame` 60× per second
             ─▶ effects/*.js               draw(ctx, frame)
```

| Folder | What's inside |
| --- | --- |
| `effects/` | One file per effect. `_template.js` is the starting point |
| `src/core/` | Audio, analysis, beat detection, render loop, shader runner, themes, settings |
| `src/` | The page: `index.html`, `main.js` (panel), `styles.css` |
| `app/` | Electron desktop app and the small local server (lists effects, live reload, saves settings) |
| `test/` | `npm test`: checks the core and every effect |
| `config/` | Default settings |

## Privacy

loopscope runs entirely on your computer. It does not record, save or send any audio, and it needs no account, API key or internet connection.

## Contributing

Pull requests are very welcome, especially new effects and color themes. Look for issues labeled [`good first issue`](../../issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) and read [CONTRIBUTING.md](CONTRIBUTING.md).

## Contributors

Thanks to everyone who has made loopscope better. Your effect could be next: see the [good first issues](https://github.com/clean09/loopscope/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).

<a href="https://github.com/clean09/loopscope/graphs/contributors"><img src="https://contrib.rocks/image?repo=clean09/loopscope" alt="Contributors" /></a>

## License

[MIT](LICENSE)
