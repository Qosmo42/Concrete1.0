import { execFileSync } from 'node:child_process'
import { readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'

// Limits apply to the uncompressed files. See https://itch.io/docs/creators/html5
function archiveFiles(directory) {
  const files = []
  let total = 0
  for (const name of readdirSync(directory, { recursive: true })) {
    const entry = statSync(resolve(directory, name))
    if (!entry.isFile()) continue
    if (name.length > 240) throw new Error(`Path exceeds itch.io's 240-character limit: ${name}`)
    if (entry.size > 200_000_000) throw new Error(`${name} exceeds itch.io's 200 MB file limit.`)
    total += entry.size
    files.push(name)
  }
  if (files.length > 1000 || total > 500_000_000) {
    throw new Error('itch.io allows up to 1,000 files and 500 MB per extracted HTML game.')
  }
  return files
}

function writeArchive(directory) {
  const files = archiveFiles(directory)
  const archive = `${directory}.zip`
  const temp = `${archive}.tmp`
  try {
    // Use relative names so index.html is at the ZIP root.
    execFileSync('cmake', ['-E', 'tar', 'cf', temp, '--format=zip', '--', ...files],
      { cwd: directory, stdio: 'inherit' })
    renameSync(temp, archive)
  } finally {
    rmSync(temp, { force: true })
  }
  return archive
}

export async function packageItch(game, publicDir, output = 'releases') {
  const outDir = resolve(output, game)
  await build({
    configFile: resolve('vite.config.ts'),
    root: resolve('src/itch'),
    mode: 'itch',
    publicDir,
    define: { 'import.meta.env.ITCH_GAME': JSON.stringify(game) },
    build: { outDir, emptyOutDir: true },
  })
  console.log(`itch.io upload: ${writeArchive(outDir)}`)
}
