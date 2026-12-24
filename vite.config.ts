import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ command }) => {
  const manifest = '.build/web/games.txt'
  const development = command === 'serve'
  const games = development && existsSync(manifest)
    ? readFileSync(manifest, 'utf8').trim().split('\n')
    : ['orbit']

  return {
    plugins: [vue()],
    base: './',
    // Never ship a checkout's other games in the published demo.
    publicDir: development ? 'public' : '.build/web/bundles/orbit',
    define: { 'import.meta.env.GAME_TARGETS': JSON.stringify(games) },
    server: { watch: { ignored: ['**/.build/**', '**/releases/**', '**/test-results/**'] } },
  }
})
