import { chromium } from 'playwright'
import { createServer } from 'vite'
import { writeFileSync, mkdirSync } from 'node:fs'
const suites = process.argv.slice(2)
const vite = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 5191, strictPort: true, hmr: false },
  optimizeDeps: { include: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', 'fflate'] },
  logLevel: 'error',
})
const results = {}
let browser
try {
  await vite.listen()
  browser = await chromium.launch(process.platform === 'darwin' ? { channel: 'chrome' } : {})
  globalThis.testHost = { browser, server: 'http://127.0.0.1:5191' }
  for (const name of suites.length
    ? suites
    : [
        'workspace',
        'entry',
        'site',
        'controls',
        'actions',
        'integration',
        'imports',
        'inspector',
        'visibility',
        'symbols',
        'sections',
        'chord-sheet',
        'handpan',
        'accidentals',
        'voices',
        'strum',
        'tab-rhythm',
        'layout',
        'preview',
        'sides',
        'arpeggios',
        'stacked-notes',
        'systems',
        'notation',
        'bends',
        'pedal-position',
        'page-breaks',
        'ranges',
        'spacing',
        'headers',
        'empty-selection',
        'font-export',
        'score',
        'tools',
        'marks',
      ]) {
    globalThis.suite = name
    process.argv.length = 2
    if (name === 'preview') process.argv.push('--preview')
    try {
      await import('./studio/' + (name === 'preview' ? 'layout' : name) + '.mjs?' + name)
      results[name] = 'pass'
    } catch (e) {
      console.error(name, e.message.slice(0, 340))
      results[name] = e.message
      process.exitCode = 1
    }
    console.log('suite', name, results[name] === 'pass')
    mkdirSync('artifacts/studio', { recursive: true })
    writeFileSync(
      suites.length ? 'artifacts/studio/subset.json' : 'artifacts/studio/results.json',
      JSON.stringify(results, null, 2),
    )
  }
} finally {
  await browser?.close()
  await vite.close()
}
