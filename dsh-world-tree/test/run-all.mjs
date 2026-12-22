/** 跑全部测试：node test/run-all.mjs（或 npm test）。 */
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))
const files = ['unit.mjs', 'v2.test.mjs', 'v4.test.mjs', 'v5.test.mjs', 'v6.test.mjs', 'v7.test.mjs', 'client.test.mjs']
let failed = 0
for (const file of files) {
  const result = spawnSync(process.execPath, [join(dir, file)], { stdio: 'inherit' })
  if (result.status !== 0) { failed += 1; console.error(`\n[FAIL] ${file} (exit ${result.status})\n`) }
}
console.log(failed === 0 ? `\n${files.length} 个测试文件全部通过` : `\n${failed} 个测试文件失败`)
if (failed > 0) process.exitCode = 1
