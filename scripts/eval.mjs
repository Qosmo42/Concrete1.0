import { loadEnv, ROOT } from '../src/env.mjs'
import { createStore } from '../src/rag.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

loadEnv()
const store = createStore({ dbPath: ':memory:' })
await store.warmup()
const cases = JSON.parse(readFileSync(join(ROOT, 'data', 'eval.json'), 'utf8'))
let hit1 = 0
let hit3 = 0
let mrr = 0
const rows = []
for (const item of cases) {
  const { matches } = await store.retrieve(item.question, { limit: 3 })
  const rank = matches.findIndex((m) => m.documentName === item.expectedDoc) + 1
  if (rank === 1) hit1++
  if (rank > 0) {
    hit3++
    mrr += 1 / rank
  }
  rows.push({
    question: item.question,
    expected: item.expectedDoc,
    top3: matches.map((m) => m.documentName).join(' > ') || '(无)',
    rank: rank || '-',
  })
}
console.table(rows)
console.log(`hit@1 = ${(hit1 / cases.length * 100).toFixed(1)}%  hit@3 = ${(hit3 / cases.length * 100).toFixed(1)}%  MRR = ${(mrr / cases.length).toFixed(3)}`)
store.close()
