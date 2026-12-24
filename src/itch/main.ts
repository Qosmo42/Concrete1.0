import { createApp } from 'vue'
import { gameTarget } from '../games/target'
import StandaloneGame from './Game.vue'

// Vite folds this condition at build time, excluding Orbit's HUD and font from other games.
const id: string = import.meta.env.ITCH_GAME
const game = id === 'orbit' ? (await import('../games/orbit')).orbitBreaker() : gameTarget(id)
document.title = game.title
createApp(StandaloneGame, { game }).mount('#app')
