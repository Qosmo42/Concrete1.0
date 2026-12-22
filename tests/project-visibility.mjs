// Derive the visible subset exclusively from verified pre-migration data.
import { compare, summarize } from './studio/baseline.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
const [markFile, toolFile] = process.argv.slice(2)
const marks = JSON.parse(readFileSync(markFile))
const tools = JSON.parse(readFileSync(toolFile))
compare('marks', marks, true)
compare('tools', tools, true)
const melodic = ['波音', '逆波音', '长波音', '长逆波音', '回音', '逆回音', '琶音', '颤音']
const counts = new Map()
const visible = marks
  .filter((row) => {
    if ([0, 1, 8].includes(row.i)) return true
    if ([10, 11, 12, 13].includes(row.i) && row.group === '通用' && melodic.includes(row.label)) return false
    return (
      ['通用', '动态', '吉他', '电吉他', '尤克里里', '贝斯', '手碟', '鼓'].includes(row.group) ||
      (row.i === 9 && row.group === '钢琴')
    )
  })
  .map((row) => {
    const key = row.kind + '/' + row.group
    const index = counts.get(key) ?? 0
    counts.set(key, index + 1)
    return { ...row, index }
  })
const active = tools.filter((row) => row.name !== '节奏音符')
console.log(visible.length, active.length)
writeFileSync(
  new URL('./studio/visible-baseline.json', import.meta.url),
  JSON.stringify({ marks: summarize('marks', visible), tools: summarize('tools', active) }, null, 2) + '\n',
)
