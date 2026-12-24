<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowLeft, ArrowRight, CodeXml, Gamepad2, Maximize, Minimize, Pause, Play, RotateCcw } from '@lucide/vue'
import SourceDialog from './demo/SourceDialog.vue'
import { useFrameRate } from './demo/useFrameRate'
import { useFullscreen } from './demo/useFullscreen'
import { orbitBreaker } from './games/orbit'
import { gameTarget, gameTitle } from './games/target'
import GameScreen from './host/GameScreen.vue'
import type { GameState } from './player'
import '@fontsource-variable/manrope'
import './style.css'

const targets = import.meta.env.GAME_TARGETS
const requested = new URLSearchParams(location.search).get('game')
const id = requested && targets.includes(requested) ? requested : 'orbit'
const example = id === 'orbit'
const game = example ? orbitBreaker() : gameTarget(id)
const alternatives = targets.filter(target => target !== id)
document.title = `${game.title} · SFML Web Player`

const player = ref<InstanceType<typeof GameScreen>>()
const stage = ref<HTMLElement>()
const dialog = ref<InstanceType<typeof SourceDialog>>()
const { supported, fullscreen, toggleFullscreen } = useFullscreen(stage, () => player.value?.focus())
const { fps, reset, sample } = useFrameRate()
const state = ref<GameState>('loading')
const paused = computed(() => state.value === 'paused')
const running = computed(() => state.value === 'running')
const playing = computed(() => game.overlay?.playing ?? true)
const result = computed(() => game.overlay?.result)
const action = computed(() => {
  if (paused.value) return 'Resume'
  if (playing.value) return 'Pause'
  return result.value ? 'Play again' : 'Launch'
})
let resumeAfterCode = false

function updateState(next: GameState) {
  state.value = next
  reset()
  if (next === 'loading') resumeAfterCode = false
}

function toggle() {
  if (paused.value) player.value?.resume()
  else if (playing.value) player.value?.pause()
  else {
    game.overlay?.launch()
    player.value?.focus()
  }
}

function openCode() {
  resumeAfterCode = running.value
  player.value?.pause()
  dialog.value?.open()
}

function closeCode() {
  if (resumeAfterCode) player.value?.resume()
}
</script>

<template>
  <header>
    <div class="brand">
      <svg viewBox="0 0 32 26" width="32" fill="currentColor" aria-hidden="true">
        <path fill-rule="evenodd" d="M5 0h3v3H5zm19 0h3v3h-3zM8 3h3v3H8zm13 0h3v3h-3zM5 9h3V6h16v3h3v3h3v3h2v8h-4v-5h-3v5H7v-5H4v5H0v-8h2v-3h3zm4 3v4h4v-4zm10 0v4h4v-4zM4 23h5v3H4zm19 0h5v3h-5z"/>
      </svg>
      <span>SFML <span>Web Player</span></span>
    </div>
    <nav aria-label="Games">
      <a v-for="target in alternatives" :key="target" class="switch-game"
        :href="target === 'orbit' ? './' : '?game=' + encodeURIComponent(target)">
        <Gamepad2 :size="18" />{{ gameTitle(target) }}
      </a>
      <button v-if="example" class="code" @click="openCode"><CodeXml :size="18" />View source</button>
    </nav>
  </header>

  <main :class="{ custom: !example }" :style="{ '--ratio': game.ratio }">
    <div class="title-row">
      <h1>{{ game.title }}</h1>
      <div class="stats">
        <span class="status" :class="{ running }">{{ state }}</span>
        <span v-if="running && fps">{{ fps }} FPS</span>
      </div>
    </div>
    <section ref="stage" class="player" :aria-label="`${game.title} game`">
      <GameScreen ref="player" :game="game" @frame="sample" @state="updateState">
        <div v-if="paused || result" class="overlay">
          <strong>{{ paused ? 'Paused' : result }}</strong>
          <button @click="toggle"><Play :size="17" fill="currentColor" />{{ action }}</button>
        </div>
      </GameScreen>
      <div class="toolbar">
        <button class="primary" :disabled="!running && !paused" @click="toggle">
          <Pause v-if="running && playing" fill="currentColor" :size="16" />
          <Play v-else fill="currentColor" :size="16" />{{ action }}
        </button>
        <button aria-label="Restart" title="Restart" @click="player?.restart()"><RotateCcw /></button>
        <div v-if="example" class="keys">
          <span><kbd><ArrowLeft /></kbd><kbd><ArrowRight /></kbd>Move</span>
          <span><kbd>Space</kbd>Launch</span>
        </div>
        <span v-if="example" class="touch-help">Tap to launch · Drag to move</span>
        <button v-if="supported" class="fullscreen"
          :aria-label="fullscreen ? 'Exit fullscreen' : 'Fullscreen'"
          :title="fullscreen ? 'Exit fullscreen' : 'Fullscreen'" @click="toggleFullscreen">
          <Minimize v-if="fullscreen" /><Maximize v-else />
        </button>
      </div>
    </section>
    <footer><span>SFML 3.1 <b>·</b> WebAssembly</span><span>{{ game.size.width }} × {{ game.size.height }}</span></footer>
  </main>

  <SourceDialog v-if="example" ref="dialog" @close="closeCode" />
</template>
