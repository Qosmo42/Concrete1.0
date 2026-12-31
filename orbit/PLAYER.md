# Playing and hosting Press It All

[Play online](https://pressitall.pages.dev/) · [Download the offline build](https://github.com/saturndec/press-it-all/releases/latest) · [Engine guide](../ENGINE.md)

Hold the press until the first crease appears in the soda can, release, then drag to inspect both sides. Try the same setup at ⅛ speed in Settings. At the material limit the press automatically lifts. Tap again to move to the next setup.

## Controls

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Lower the press | Hold the scene or press button | Hold Space or Enter |
| Pause and continue | Release, then hold again | Release and hold again |
| Orbit | Drag | |
| Zoom | Scroll or pinch | |
| Pan | Right-drag or drag with two fingers | |
| Change object | Open the collection | G |
| Change setup | Select the object name | V |
| Recenter or view from above | Use the camera controls | R or T |
| Mute, hide controls or go fullscreen | Use the toolbar and settings | M, I or F |

The collection also includes a sound quiz. The game selects English, Spanish or Japanese from your browser language and defaults to English. The open-source build stores preferences and progress in local storage and includes no gameplay analytics.

## Play the downloaded game

Use a recent browser with WebGL 2, WebAssembly SIMD, Web Audio and gzip `DecompressionStream`. Extract `press-it-all-web.zip`. Open a terminal in the folder containing `index.html` and run

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Visit [127.0.0.1:4173](http://127.0.0.1:4173/). On Windows, `py -3` can replace `python3`. Use an HTTP server because browsers restrict requests for scene data opened directly with `file://`.

## Develop and self-host

With Node.js 22 or later and npm installed, run

```sh
git clone https://github.com/saturndec/press-it-all.git
cd press-it-all
npm ci
npm run dev
```

The first can, workshop, sound and selection cards are included. The [local server](../tools/dev.mjs) fetches missing data from the public game as needed. Each chunk is checked for size and SHA-256 before caching in `.cache/data/`. Restart after changing the source.

To build the complete site, run

```sh
npm run build
npm run serve
```

The output in `dist/` works on a static host without a backend. Serve `.bin` files as `application/octet-stream` and keep their bytes intact. The game decompresses their internal gzip layer.

A full build downloads about 1 GB the first time. Run `npm run assets` to prefetch the data, or point `PRESS_ASSET_DIR` at the extracted release's `data` directory. With that variable set, missing chunks must exist locally. For example, on macOS or Linux use `PRESS_ASSET_DIR=/path/to/data npm run build`.
