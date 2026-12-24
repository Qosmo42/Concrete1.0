import { spawnSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { delimiter, resolve } from 'node:path'

const version = '4.0.23'
const sdk = resolve('.build/emsdk')
const buildDir = resolve('.build/web')

function run(command, ...args) {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit' })
  if (error?.code === 'ENOENT') {
    throw new Error(`${command} not found. See the prerequisites in README.md.`)
  }
  if (error) throw error
  if (status !== 0) throw new Error(`${command} failed with status ${status}.`)
}

export function installSdk() {
  if (!existsSync(sdk)) {
    run('git', 'clone', '--branch', version, '--depth', '1', 'https://github.com/emscripten-core/emsdk.git', sdk)
  }
  for (const action of ['install', 'activate']) {
    run('python3', resolve(sdk, 'emsdk.py'), action, version)
  }
}

export function compileGames(target) {
  const config = resolve(sdk, '.emscripten')
  if (existsSync(config)) {
    // Emscripten invalidates its shared cache when the same SDK is reached
    // through different symlinks. Use the canonical path for both lookups.
    process.env.EM_CONFIG = realpathSync(config)
    const root = realpathSync(sdk)
    process.env.PATH = resolve(root, 'upstream/emscripten') + delimiter + process.env.PATH
  }
  run('emcmake', 'cmake', '-S', '.', '-B', buildDir, '-G', 'Ninja', '-DCMAKE_BUILD_TYPE=Release')
  run('cmake', '--build', buildDir, '--parallel', ...(target ? ['--target', target] : []))
  return buildDir
}
