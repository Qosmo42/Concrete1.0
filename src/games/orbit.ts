import { h, reactive } from 'vue'
import type { SfmlModule } from '../player'
import OrbitHud from './OrbitHud.vue'
import { gameTarget, type Game } from './target'

/** Keep the example's exports here so neither host needs to know the C API. */
export function orbitBreaker(): Game {
  const initial = { score: 0, lives: 3, flying: false, won: false }
  const stats = reactive({ ...initial })
  let game: SfmlModule | undefined

  function frame() {
    if (!game) return
    stats.score = Number(game._gameScore())
    stats.lives = Number(game._gameLives())
    stats.flying = Boolean(game._gameFlying())
    stats.won = Boolean(game._gameWon())
  }

  return gameTarget('orbit', {
    Hud: () => h(OrbitHud, { score: stats.score, lives: stats.lives }),
    get playing() { return stats.flying },
    get result() {
      if (stats.won) return 'You win!'
      return stats.lives === 0 ? 'Game over' : ''
    },
    setModule(module) {
      game = module
      if (game) frame()
      else Object.assign(stats, initial)
    },
    frame,
    launch() {
      game?._launch()
    },
  })
}
