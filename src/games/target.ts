import { reactive, type Component } from 'vue'
import type { SfmlModule } from '../player'

/** Only games with custom HTML controls need to supply an overlay. */
export interface GameOverlay {
  Hud: Component
  readonly playing: boolean
  readonly result: string
  setModule(module?: SfmlModule): void
  frame(): void
  launch(): void
}

export function gameTitle(id: string) {
  if (id === 'orbit') return 'Orbit Breaker'
  return id.replace(/[_-]/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
}

export type Game = ReturnType<typeof gameTarget>

export function gameTarget(id: string, overlay?: GameOverlay) {
  // Reserve space before the first frame. The actual canvas size takes precedence.
  const size = reactive({ width: 960, height: 540 })

  return {
    id,
    title: gameTitle(id),
    src: `./games/${id}.js`,
    overlay,
    size,
    get ratio() { return size.width / size.height },
    resize(width: number, height: number) {
      if (width <= 0 || height <= 0) return
      size.width = width
      size.height = height
    },
  }
}
