# SFML Web Player

Build a C++ SFML game for the browser, embed it in Vue 3 or plain TypeScript, or export a standalone ZIP for itch.io. Your game keeps its own `main()`, window, event loop and drawing code. The player runs WebAssembly and renders through WebGL without SDL.

[Quick start](#quick-start) · [Add a game](#add-a-game) · [Publishing](#publishing) · [Player API](docs/player-api.md) · [Contributing](CONTRIBUTING.md)

![Orbit Breaker running in the Vue player with score, lives and playback controls](docs/orbit-breaker.png)

## Quick start

Install Node.js 22.12+ or 24, npm, Git, Python 3, CMake 3.28+, Ninja and `patch`. The first build downloads the compiler and SFML sources. Allow several minutes and a few GB of disk space. A native SFML installation is optional.

```sh
git clone https://github.com/Blich-Studio/sfml-web-player.git
cd sfml-web-player
npm ci
npm run setup:wasm
npm run dev
```

Open the URL Vite prints. **Orbit Breaker** ships with this repository. Launch with **Space**, a click or a tap. Move with **← / →**, the mouse or a finger. The demo has pause, restart, fullscreen and a source viewer.

`setup:wasm` installs Emscripten 4.0.23 in `.build/emsdk/` and compiles the configured games. You can skip it if a compatible `emcmake` is already on your PATH.

### Daily workflow

Run commands from the repository root. After editing C++ or assets, keep Vite running, run **`npm run build:wasm`** in a second terminal and reload the page. Vue and CSS changes use Vite's live reload.

| Goal | Command | Result |
| --- | --- | --- |
| Develop locally | `npm run dev` | Incremental C++ build and Vite dev server |
| Recompile games | `npm run build:wasm` | JS, Wasm and optional data in `public/games/` |
| Build the full demo | `npm run build` | Type-checked production site in `dist/` |
| Preview the demo | `npm run preview` | Local HTTP server for `dist/` |
| Export one game | `npm run build:itch -- orbit` | `releases/orbit.zip` and an unpacked copy |
| Check types | `npm run check` | Vue and TypeScript diagnostics |
| Run fast tests | `npm run test:unit` | Clock, frame scheduling and CLI argument checks |
| Run all tests | `npm test` | Production build, unit tests and Chromium tests |

Before the first full test run, install Chromium with `npx playwright install chromium`. See [Contributing](CONTRIBUTING.md) for focused checks.

## Add a game

Start with the included [Orbit Breaker sources](examples/orbit-breaker/) or your own SFML 3 project. Add a target to [CMakeLists.txt](CMakeLists.txt). Include all C++ translation units.

```cmake
sfml_web_game(my_game
    SOURCES
        games/my_game/main.cpp
        games/my_game/Game.cpp
    ASSETS games/my_game/assets
)
```

Omit `ASSETS` for games without packaged files. The directory is mounted at `/assets` in the virtual filesystem. A file named `games/my_game/assets/ship.png` is available to C++ as `assets/ship.png`. Use `target_include_directories(my_game PRIVATE ...)` for extra include paths.

Restart `npm run dev` after adding a target. Select it from the game switcher or open `/?game=my_game`. The player reads the canvas dimensions from SFML. Games that draw their own interface need no extra JavaScript exports.

See [Publishing](#publishing) to embed this target in an app or build a standalone page.

### Keep an external game private

Declare local projects in `games.local.cmake` at the repository root. This optional, ignored file uses the same helper as [CMakeLists.txt](CMakeLists.txt). For example, the following configuration builds an external project without changing its native build.

```cmake
set(game_dir "/absolute/path/to/my-game")
sfml_web_game(my_game
    SOURCES "${game_dir}/src/main.cpp" "${game_dir}/src/Game.cpp"
    ASSETS "${game_dir}/assets"
)
```

Local targets appear in the development server. Keep that server private. The production demo includes only Orbit Breaker, and standalone builds contain only the selected target. Keep private assets out of the repository and review the contents of a ZIP before distributing it.

## Publishing

Choose where players will open the game. The examples use the included `orbit` target. Substitute your target name in commands and loader URLs.

| Where the game runs | Build in this repository | What to publish |
| --- | --- | --- |
| [Vue 3 app](#vue-3) | `npm run build:wasm` | Your app with the `SfmlGame` component and game files |
| [Direct TypeScript](#direct-typescript) | `npm run build:wasm` | Your site with the `mountSfml` runtime and game files |
| [itch.io](#publish-on-itchio) | `npm run build:itch -- orbit` | The generated `releases/orbit.zip` |

### Prepare the files for Vue or TypeScript

For itch.io, [skip to the ZIP instructions](#publish-on-itchio). For an existing web app, run the following from the player repository. Set `app` to your app's root directory. These examples use [Vite's public directory](https://vite.dev/guide/assets.html#the-public-directory).

```sh
app=../my-site
target=orbit
npm run build:wasm
mkdir -p "$app/src/sfml" "$app/public/games"
cp src/player.ts "$app/src/sfml/"
cp -R src/runtime "$app/src/sfml/"
cp "public/games/$target.js" "public/games/$target.wasm" "$app/public/games/"
if [ -f "public/games/$target.data" ]; then
  cp "public/games/$target.data" "$app/public/games/"
fi
cp LICENSE "$app/public/sfml-web-player-license.txt"
cp public/third-party-notices.txt "$app/public/"
```

Keep each game's files together on the same origin as your page. Pass the **JS loader** to the player. It finds the Wasm and optional data beside it. Repeat the build and copy step after C++ or asset changes.

For both integrations, run `npm run build` **in your app** after adding the code below. Deploy the contents of its `dist/` directory to your web host. Serve `.wasm` as `application/wasm`. If your site lives under a path such as `/arcade/`, set [Vite's base path](https://vite.dev/guide/build.html#public-base-path) accordingly. The snippets use `import.meta.env.BASE_URL` to keep loader URLs under that path.

### Vue 3

Also copy [SfmlGame.vue](src/SfmlGame.vue) from the player repository.

```sh
cp src/SfmlGame.vue "$app/src/sfml/"
```

In your app's `src/App.vue`, mount the component. It follows the canvas aspect ratio and cleans up when Vue unmounts it.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import SfmlGame from './sfml/SfmlGame.vue'

const player = ref<InstanceType<typeof SfmlGame>>()
const src = `${import.meta.env.BASE_URL}games/orbit.js`
</script>

<template>
  <SfmlGame ref="player" :src="src" title="Orbit Breaker"
    @ready="player?.focus()" @error="console.error" />
  <button @click="player?.restart()">Restart</button>
</template>
```

To publish the included Vue demo as-is, run `npm run build` in **this repository** and deploy its `dist/`. That build includes Orbit Breaker, the toolbar, the score display and the source viewer.

### Direct TypeScript

Use [mountSfml](src/player.ts) without Vue. Give the player a sized container in your app's `index.html`.

```html
<div id="game" style="position:relative;overflow:hidden;width:100%;aspect-ratio:16/9"></div>
<script type="module" src="/src/main.ts"></script>
```

Mount the game in `src/main.ts`. Adjust the container's aspect ratio for your game.

```ts
import { mountSfml } from './sfml/player'

const host = document.querySelector<HTMLElement>('#game')!
const player = mountSfml(host, {
  src: `${import.meta.env.BASE_URL}games/orbit.js`,
  title: 'Orbit Breaker',
  onReady: () => player.focus(),
  onError: console.error,
})
```

Call `player.destroy()` before removing or replacing the game. The [player API](docs/player-api.md) covers pause, resume, events and custom overlays. Both minimal embeds show the SFML canvas. Orbit Breaker's HTML score and lives display comes from its [optional adapter](src/games/orbit.ts).

### Publish on itch.io

Build a standalone game page directly from this repository. No separate web app is needed.

```sh
npm run build:itch -- orbit
npm run preview -- --outDir releases/orbit
```

1. Try the unpacked build at the local preview URL. Click inside the game to give it keyboard focus.
2. Upload **`releases/orbit.zip`** as an **HTML Game** for browser play. The build checks [itch.io's archive limits](https://itch.io/docs/creators/html5#zip-file-requirements) and puts `index.html` at the root with relative URLs.
3. Choose **Embed in page** at your game's native size, such as **960 × 540** for Orbit Breaker. Keep Click to Play enabled and optionally enable itch.io's fullscreen button.
4. Check the hosted draft before publishing. See [itch.io's HTML5 guide](https://itch.io/docs/creators/html5) for embed options.

Replace `orbit` with any configured target. With no argument, `npm run build:itch` uses `SFML_DEFAULT_GAME` from your environment or `.env.local` and falls back to `orbit`. See [.env.example](.env.example). Exporting a ZIP leaves `dist/` untouched. Include relevant credits in [third-party notices](public/third-party-notices.txt) before distributing a build.

## Compatibility and troubleshooting

This project builds C++20 source using a [pinned community port of SFML 3.1](https://github.com/Zombieschannel/SFML/tree/e6411bb48741e93045a2b1c3adc8e6783fcd6f70) and a [local patch](cmake/sfml-web.patch). Each instance supports one window, Graphics, Window and System. Audio and Network are disabled. The renderer uses EGL, OpenGL ES 2 and WebGL 1. Desktop executables, native plugins and arbitrary desktop OpenGL calls cannot run directly.

| Symptom | What to check |
| --- | --- |
| `emcmake` is missing | Run `npm run setup:wasm` in the repository root. |
| A source change is missing | Rebuild with `npm run build:wasm` and reload, or regenerate the ZIP for a release. |
| Blank game or missing assets | Serve over HTTP. Check filename case, relative URLs and the server's `application/wasm` MIME type. Keep the loader, Wasm and data together. |
| The page freezes | Ensure each iteration reaches `window.display()` or returns from `main()`. Avoid blocking waits, sleeps and desktop frame limiters. |
| Keyboard controls do nothing | Click the game canvas. Tab moves focus out of the player. |

For setup problems or reproducible bugs, see the [contribution guide](CONTRIBUTING.md) or [open an issue](https://github.com/Blich-Studio/sfml-web-player/issues).

## License

SFML Web Player is available under the [MIT License](LICENSE). The demo and standalone builds include a copy as `sfml-web-player-license.txt`. Third-party components retain their [own licenses](public/third-party-notices.txt).
