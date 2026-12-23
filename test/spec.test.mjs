// The official PURL test suite (package-url/purl-spec tests/, vendored in test/spec, MIT).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { PurlError, build, parse } from '../dist/index.js'

const root = fileURLToPath(new URL('./spec', import.meta.url))
const files = []
;(function walk (dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) walk(path)
    else if (path.endsWith('.json')) files.push(path)
  }
})(root)
const cases = files.sort().flatMap((file) => JSON.parse(readFileSync(file, 'utf8')).tests)

// Contradictions in the suite, documented in the README (same as the Python package).
const DEVIATIONS = new Set(['maven-014', 'git-001'])

function run (c) {
  const strict = c.test_group === 'required'
  if (c.test_type === 'parse') return parse(c.input, { strict }).toJSON()
  if (c.test_type === 'build') {
    const i = c.input
    return build({ type: i.type, name: i.name, namespace: i.namespace, version: i.version, qualifiers: i.qualifiers, subpath: i.subpath }, { strict }).toString()
  }
  return parse(c.input, { strict }).toString()
}

function expected (c) {
  const output = c.expected_output
  if (output && typeof output === 'object') {
    const qualifiers = Object.fromEntries(Object.entries(output.qualifiers ?? {}).filter(([, v]) => v !== null))
    return { ...output, qualifiers: Object.keys(qualifiers).length ? qualifiers : null }
  }
  return output
}

test('suite size', () => assert.ok(cases.length >= 596))

for (const c of cases) {
  test(`${c.test_case_id} (${c.test_group} ${c.test_type})`, () => {
    let outcome
    try {
      outcome = { value: run(c) }
    } catch (error) {
      if (!(error instanceof PurlError)) throw error
      outcome = { error }
    }
    const ok = c.expected_failure ? 'error' in outcome : ('value' in outcome && JSON.stringify(sortKeys(outcome.value)) === JSON.stringify(sortKeys(expected(c))))
    if (DEVIATIONS.has(c.test_case_id)) assert.equal(ok, false, 'documented deviation now passes: update DEVIATIONS')
    else assert.ok(ok, `${JSON.stringify(c.input)} -> ${JSON.stringify(outcome.value ?? String(outcome.error))}, expected ${JSON.stringify(expected(c))}`)
  })
}

test('maven-014 passes in lenient mode', () => {
  const c = cases.find((x) => x.test_case_id === 'maven-014')
  assert.deepEqual(sortKeys(parse(c.input, { strict: false }).toJSON()), sortKeys(expected(c)))
})

function sortKeys (value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]))
  }
  return value
}
