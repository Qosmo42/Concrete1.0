import { ref } from 'vue'

export function useFrameRate() {
  const fps = ref(0)
  let start = 0
  let frames = 0

  function reset() {
    fps.value = 0
    start = performance.now()
    frames = 0
  }

  function sample(time: number) {
    frames++
    const elapsed = time - start
    if (elapsed < 1000) return
    fps.value = Math.round(frames * 1000 / elapsed)
    frames = 0
    start = time
  }

  return { fps, reset, sample }
}
