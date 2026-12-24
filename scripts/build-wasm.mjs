import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileGames, installSdk } from './toolchain.mjs'

function releaseTarget(args) {
  const game = args[0] ?? (process.env.SFML_DEFAULT_GAME || 'orbit')
  if (args.length > 1 || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(game)) {
    throw new Error('Usage: npm run build:itch -- <game-target>')
  }
  return game
}

async function main([mode, ...args]) {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')

  if (mode === '--itch') {
    const game = releaseTarget(args)
    const build = compileGames(`${game}-bundle`)
    const { packageItch } = await import('./package-itch.mjs')
    await packageItch(game, resolve(build, 'bundles', game), process.env.ITCH_OUT_DIR || 'releases')
    return
  }

  if (args.length || (mode && mode !== '--setup' && mode !== '--demo')) {
    throw new Error('Expected --setup, --demo, --itch [game], or no arguments.')
  }
  if (mode === '--setup') installSdk()
  compileGames(mode === '--demo' ? 'orbit-bundle' : undefined)
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
