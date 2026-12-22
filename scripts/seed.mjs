import { loadEnv, ROOT } from '../src/env.mjs'
import { createStore } from '../src/rag.mjs'
import { join } from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'

loadEnv()
const store = createStore()
const vectorReady = await store.warmup({ seed: false })
store.clearDocuments()
const dir = join(ROOT, 'data', 'seed')
for (const file of readdirSync(dir).filter((f) => /\.(md|txt)$/i.test(f)).sort()) {
  const result = await store.ingestText(file, readFileSync(join(dir, file), 'utf8'))
  console.log(`已导入 ${result.name}: ${result.chunks} 个片段，${result.embedded} 个带向量`)
}
console.log('向量模型:', vectorReady ? '就绪' : '不可用（仅关键词检索）')
console.log(store.stats())
store.close()
