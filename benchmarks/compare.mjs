// Scores JS PURL libraries on the official PURL test suite (../test/spec), per test group.
// Run: npm run build --prefix .. && npm install && npm run compare
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import * as ours from '../dist/index.js'

const require = createRequire(import.meta.url)
const { PackageURL } = require('packageurl-js')
const root = fileURLToPath(new URL('../test/spec', import.meta.url))
const files = []
;(function walk (dir) { for (const e of readdirSync(dir)) { const p = join(dir, e); statSync(p).isDirectory() ? walk(p) : p.endsWith('.json') && files.push(p) } })(root)
const cases = files.sort().flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).tests)

const norm = (o) => ({
  type: o.type ?? null, namespace: o.namespace ?? null, name: o.name ?? null, version: o.version ?? null,
  qualifiers: (() => { const q = Object.entries(o.qualifiers ?? {}).filter(([, v]) => v != null).sort(); return q.length ? Object.fromEntries(q) : null })(),
  subpath: o.subpath ?? null
})

const libraries = {
  '@rootweave/purl-ecma427': [JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version, (c) => {
    const strict = c.test_group === 'required'
    if (c.test_type === 'parse') return norm(ours.parse(c.input, { strict }).toJSON())
    if (c.test_type === 'build') return ours.build(c.input, { strict }).toString()
    return ours.parse(c.input, { strict }).toString()
  }],
  'packageurl-js': [require('packageurl-js/package.json').version, (c) => {
    if (c.test_type === 'parse') return norm(PackageURL.fromString(c.input))
    if (c.test_type === 'build') { const i = c.input; return new PackageURL(i.type, i.namespace, i.name, i.version, i.qualifiers, i.subpath).toString() }
    return PackageURL.fromString(c.input).toString()
  }]
}

console.log(`${cases.length} cases\n\n| Library | Version | Required | Recommended |\n|---|---|---:|---:|`)
for (const [name, [version, run]] of Object.entries(libraries)) {
  const score = { required: [0, 0], recommended: [0, 0] }
  for (const c of cases) {
    let got, failed = false
    try { got = run(c) } catch { failed = true }
    const want = c.expected_output && typeof c.expected_output === 'object' ? norm(c.expected_output) : c.expected_output
    const ok = c.expected_failure ? failed : (!failed && JSON.stringify(got) === JSON.stringify(want))
    score[c.test_group][0] += ok ? 1 : 0
    score[c.test_group][1] += 1
  }
  console.log(`| ${name} | ${version} | ${score.required.join('/')} | ${score.recommended.join('/')} |`)
}
