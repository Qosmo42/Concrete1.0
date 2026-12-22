import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const { version } = JSON.parse(readFileSync('packages/core/package.json', 'utf8'))
const old = '0.1.0-alpha.0'
const dir = mkdtempSync('artifacts/roundtrip-')
const vite = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 5194, strictPort: true, hmr: false },
  logLevel: 'error',
})
let browser
try {
  for (const v of [old, version]) {
    const pack = 'artifacts/voxsplit-score-core-' + v + '.tgz'
    execFileSync('tar', ['-xzf', pack, '-C', dir, '--strip-components', '1', 'package/dist'])
    execFileSync('mv', [dir + '/dist', dir + '/' + v])
  }
  writeFileSync(dir + '/index.html', '<!doctype html><meta charset="utf-8"><title>Migration</title>')
  await vite.listen()
  browser = await chromium.launch(process.platform === 'darwin' ? { channel: 'chrome' } : {})
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:5194/' + dir + '/')
  const rows = await page.evaluate(
    async ([old, version]) => {
      const prev = await import('./' + old + '/index.js')
      const next = await import('./' + version + '/index.js')
      const shape = (doc) =>
        JSON.stringify([
          doc.score.scoreType,
          doc.score.title,
          doc.score.bpm,
          doc.partsList().map((p) => [p.notation, p.measures.length, p.volume, p.name]),
          doc.score.style.lineSpacing,
        ])
      return prev.scoreKinds.map((kind) => {
        const original = prev.ScoreDocument.fromXML(prev.newScoreXml(kind, 12))
        original.setScoreInfo({ title: '升级验证 ' + kind, bpm: 90 }).execute()
        original.setStyle({ lineSpacing: 1.3 }).execute()
        const upgrade = next.ScoreDocument.fromXML(original.toXML())
        const same = shape(original) === shape(upgrade)
        upgrade.setPartVolume(upgrade.partsList()[0].id, 42).execute()
        const rollback = prev.ScoreDocument.fromXML(upgrade.toXML())
        return {
          kind,
          same,
          rollback: shape(upgrade) === shape(rollback) && rollback.partsList()[0].volume === 42,
        }
      })
    },
    [old, version],
  )
  writeFileSync('artifacts/migration.json', JSON.stringify({ old, version, rows }, null, 2))
  assert.equal(rows.length, 15)
  assert.ok(rows.every((x) => x.same && x.rollback))
  console.log(old, version, 'upgrade and rollback', rows.length)
} finally {
  await browser?.close()
  await vite.close()
  rmSync(dir, { recursive: true, force: true })
}
