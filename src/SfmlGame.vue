<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { mountSfml, type GameState, type SfmlModule } from './player'

const props = defineProps<{ src: string; title: string }>()
const emit = defineEmits<{
  ready: [game: SfmlModule]
  state: [value: GameState]
  error: [error: Error]
  resize: [width: number, height: number]
  frame: [time: number]
}>()
const host = ref<HTMLElement>()
const ratio = ref('16 / 9')
let player: ReturnType<typeof mountSfml> | undefined

function restart() {
  player?.destroy()
  if (!host.value) return
  player = mountSfml(host.value, {
    src: props.src,
    title: props.title,
    onReady: game => emit('ready', game),
    onState: state => emit('state', state),
    onError: error => emit('error', error),
    onFrame: time => emit('frame', time),
    onResize(width, height) {
      ratio.value = `${width} / ${height}`
      emit('resize', width, height)
    },
  })
}

onMounted(restart)
watch(() => props.src, restart)
onBeforeUnmount(() => player?.destroy())
defineExpose({
  restart,
  pause: () => player?.pause(),
  resume: () => player?.resume(),
  focus: () => player?.focus(),
})
</script>

<template>
  <div ref="host" class="sfml-game" :style="{ aspectRatio: ratio }"></div>
</template>

<style scoped>
.sfml-game {
  position: relative;
  overflow: hidden;
  width: 100%;
}
</style>
