# Embedding the player

[Back to the README](../README.md) · [Build a game](../README.md#add-a-game)

Build with `npm run build:wasm`. Each target produces a classic JS loader, a `.wasm` binary and an optional `.data` bundle in `public/games/`. Copy those files together to a directory served by your application. Pass the **JS loader URL** as `src`. The player resolves the other files beside the loader, including when the page is hosted under a subdirectory.

Use only game builds you trust. The player creates a same-origin iframe to isolate SFML's canvas and input handlers. The game has script access to the host page. Cross-origin loader URLs are rejected.

## Vue 3

Use [SfmlGame.vue](../src/SfmlGame.vue) with [player.ts](../src/player.ts) and the [runtime directory](../src/runtime/). Preserve their relative locations. No demo components or game-specific overlay are required.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import SfmlGame from './SfmlGame.vue'
import type { GameState } from './player'

const player = ref<InstanceType<typeof SfmlGame>>()
const state = ref<GameState>('loading')
</script>

<template>
  <SfmlGame ref="player" src="./games/orbit.js" title="Orbit Breaker"
    @ready="player?.focus()" @state="state = $event" @error="console.error" />
  <button v-if="state === 'running'" @click="player?.pause()">Pause</button>
  <button v-if="state === 'paused'" @click="player?.resume()">Resume</button>
  <button @click="player?.restart()">Restart</button>
</template>
```

The component fills the available width and updates its aspect ratio from the canvas. Changing `src` or calling `restart()` destroys the current instance and creates a new one. Vue handles cleanup on unmount.

## Plain TypeScript

Use [player.ts](../src/player.ts) and [runtime/](../src/runtime/) without Vue. The host needs a nonzero size, relative positioning and clipped overflow.

```html
<div id="game" style="position:relative;overflow:hidden;width:100%;aspect-ratio:16/9"></div>
```

```ts
import { mountSfml } from './player'

const host = document.querySelector<HTMLElement>('#game')!
const player = mountSfml(host, {
  src: './games/orbit.js',
  title: 'Orbit Breaker',
  onReady: () => player.focus(),
  onState: state => console.log(state),
  onError: error => console.error(error),
})

// When leaving the page or replacing this game, call player.destroy().
```

The controller exposes `focus()`, `pause()`, `resume()` and `destroy()`. To restart, destroy the instance and call `mountSfml` again. The plain API leaves visibility handling to the host.

## Events

| Vue event | TypeScript callback | Payload and timing |
| --- | --- | --- |
| `ready` | `onReady` | Current Emscripten module after starting `main()` |
| `state` | `onState` | `loading`, `running`, `paused`, `ended` or `error` |
| `frame` | `onFrame` | Browser frame timestamp in milliseconds, before C++ resumes |
| `resize` | `onResize` | Native canvas width and height in pixels |
| `error` | `onError` | An `Error` describing a load or runtime failure |

The first `display()` reports the canvas size and transitions to `running`. The browser schedules frames through `requestAnimationFrame`. The patched SFML backend suspends the C++ stack at each `display()` using Asyncify.

Pausing suspends the loop and subtracts paused time from the monotonic clock that drives `sf::Clock`. Wall time and browser timestamps continue advancing. Consider capping large time steps as the [example simulation](../examples/orbit-breaker/game.cpp) does. In the demo you resume manually after switching tabs. The standalone page resumes a game it paused when the tab became hidden.

## Optional C++ exports

SFML handles drawing and input without custom exports. To expose data to an HTML overlay, export small synchronous functions. For a game that owns an integer `score`, the C++ side might look like this.

```cpp
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
extern "C" EMSCRIPTEN_KEEPALIVE int readScore() { return score; }
#endif
```

Use the module received through `ready` to call `game._readScore()`. Keep a reference only for the lifetime of that instance. Avoid blocking or calling `display()` from an export. The [example exports](../examples/orbit-breaker/main.cpp) and [Orbit adapter](../src/games/orbit.ts) show how to read game state and send a launch command. The sample score and lives display belongs to that adapter.
