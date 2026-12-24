<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import SfmlGame from '../SfmlGame.vue'
import type { GameState, SfmlModule } from '../player'
import type { Game } from '../games/target'

const props = defineProps<{ game: Game; resumeOnVisible?: boolean }>()
const emit = defineEmits<{
  state: [value: GameState]
  frame: [time: number]
}>()
const player = ref<InstanceType<typeof SfmlGame>>()
const state = ref<GameState>('loading')
const error = ref('')
let pausedByTab = false

function updateState(next: GameState) {
  state.value = next
  if (next === 'loading' || next === 'ended' || next === 'error') {
    pausedByTab = false
    error.value = ''
    props.game.overlay?.setModule()
  }
  emit('state', next)
}

function ready(instance: SfmlModule) {
  props.game.overlay?.setModule(instance)
  if (document.hidden) visibilityChanged()
  else player.value?.focus()
}

function frame(time: number) {
  props.game.overlay?.frame()
  emit('frame', time)
}

function visibilityChanged() {
  if (document.hidden && state.value === 'running') {
    if (!props.resumeOnVisible && props.game.overlay?.playing === false) return
    pausedByTab = true
    player.value?.pause()
  } else if (!document.hidden && pausedByTab) {
    pausedByTab = false
    if (props.resumeOnVisible) player.value?.resume()
  }
}

onMounted(() => document.addEventListener('visibilitychange', visibilityChanged))
onUnmounted(() => {
  document.removeEventListener('visibilitychange', visibilityChanged)
  props.game.overlay?.setModule()
})

defineExpose({
  restart: () => player.value?.restart(),
  pause: () => player.value?.pause(),
  resume: () => player.value?.resume(),
  focus: () => player.value?.focus(),
})
</script>

<template>
  <div class="screen">
    <SfmlGame ref="player" :src="game.src" :title="game.title"
      @ready="ready" @frame="frame" @state="updateState" @error="error = $event.message"
      @resize="game.resize" />
    <div v-if="state === 'loading'" class="overlay" role="status">Loading game…</div>
    <div v-else-if="state === 'error' || state === 'ended'" class="overlay">
      <span role="alert">{{ error || 'Game ended' }}</span>
      <button @click="player?.restart()">Restart game</button>
    </div>
    <template v-else>
      <component :is="game.overlay.Hud" v-if="game.overlay" />
      <slot />
    </template>
  </div>
</template>

<style>
.screen {
  position: relative;
  container-type: inline-size;
}
.overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  text-align: center;
  overflow-wrap: anywhere;
}
</style>
