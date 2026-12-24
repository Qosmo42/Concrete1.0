<script setup lang="ts">
import type { Game } from '../games/target'
import GameScreen from '../host/GameScreen.vue'

defineProps<{ game: Game }>()
</script>

<template>
  <main :style="{ '--ratio': game.ratio }">
    <GameScreen :game="game" resume-on-visible>
      <div v-if="game.overlay && !game.overlay.playing" class="overlay hint">
        <strong v-if="game.overlay.result">{{ game.overlay.result }}</strong>
        Press Space or tap to {{ game.overlay.result ? 'play again' : 'launch' }}
      </div>
    </GameScreen>
  </main>
</template>

<style>
#app {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  color: white;
  font: 16px system-ui, sans-serif;
}
main { width: min(100vw, calc(100dvh * var(--ratio))) }
.overlay { gap: 1em; padding: 5%; background: #000c }
.overlay button { padding: .6em 1em; font: inherit; cursor: pointer }
.hint {
  top: 62%;
  bottom: auto;
  padding: 2%;
  font: 1.7cqw 'Press Start 2P', monospace;
  pointer-events: none;
  background: #100c28b8;
}
</style>
