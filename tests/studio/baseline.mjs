import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { deepStrictEqual } from 'node:assert'
export function summarize(suite, rows) {
  const groups = {}
  const push = (kind, value) => (groups[kind] ??= []).push(value)
  if (suite === 'score') {
    for (const key of Object.keys(rows).sort()) push(key.split(':')[0], [key, rows[key]])
  } else if (suite === 'marks') {
    for (const item of rows) push(item.kind, item)
  } else {
    for (const { i, id, blank, state } of rows) push(i, [id, blank, state])
  }
  return Object.fromEntries(
    Object.entries(groups).map(([kind, values]) => [
      kind,
      { count: values.length, sha256: createHash('sha256').update(JSON.stringify(values)).digest('hex') },
    ]),
  )
}
export function compare(suite, rows, original = false) {
  const reference = JSON.parse(
    readFileSync(
      new URL(original || suite === 'score' ? './baseline.json' : './visible-baseline.json', import.meta.url),
    ),
  )
  deepStrictEqual(summarize(suite, rows), reference[suite])
}
