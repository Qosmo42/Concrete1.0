import { onMounted, onUnmounted, ref, type Ref } from 'vue'

export function useFullscreen(stage: Ref<HTMLElement | undefined>, focus: () => void) {
  const supported = ref(document.fullscreenEnabled)
  const fullscreen = ref(false)

  function sync() {
    fullscreen.value = document.fullscreenElement === stage.value
    focus()
  }

  async function toggleFullscreen() {
    try {
      if (fullscreen.value) await document.exitFullscreen()
      else await stage.value?.requestFullscreen()
    } catch {
      // An embedding page may deny fullscreen even when the browser supports it.
      supported.value = false
      focus()
    }
  }

  onMounted(() => document.addEventListener('fullscreenchange', sync))
  onUnmounted(() => document.removeEventListener('fullscreenchange', sync))
  return { supported, fullscreen, toggleFullscreen }
}
