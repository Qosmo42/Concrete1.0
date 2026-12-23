import fs from 'node:fs'
import path from 'node:path'

const BENCH_DIR = 'E:\\Tools\\cinnabar-bench'
fs.rmSync(BENCH_DIR, { recursive: true, force: true })
fs.mkdirSync(path.join(BENCH_DIR, 'manuscript'), { recursive: true })
fs.mkdirSync(path.join(BENCH_DIR, 'bible'), { recursive: true })

const para = 'Wei Lin walked beneath the misty slate eaves of [[Jade Mountain]], watching the cracked [[Cinnabar Seal]] hum softly against his wrist while rain turned the courtyard lanterns amber. '.repeat(12)
const sceneText = `---\ntitle: "Bench Scene"\nstatus: draft\n---\n${(para + '\n\n').repeat(5)}`

const t0 = performance.now()
let totalWords = 0
for (let i = 1; i <= 120; i++) {
  const file = path.join(BENCH_DIR, 'manuscript', `sc-${String(i).padStart(3, '0')}.md`)
  fs.writeFileSync(file, sceneText)
  totalWords += sceneText.split(/\s+/).length
}
for (let i = 1; i <= 80; i++) {
  fs.writeFileSync(path.join(BENCH_DIR, 'bible', `card-${String(i).padStart(3, '0')}.md`), `---\nname: "Entity ${i}"\ntype: character\n---\nLore body.`)
}
const genMs = Math.round(performance.now() - t0)

const t1 = performance.now()
const files = fs.readdirSync(path.join(BENCH_DIR, 'manuscript'))
let linkCount = 0
let scannedWords = 0
for (const f of files) {
  const raw = fs.readFileSync(path.join(BENCH_DIR, 'manuscript', f), 'utf8')
  scannedWords += raw.split(/\s+/).length
  const m = raw.match(/\[\[[^\]]+\]\]/g)
  if (m) linkCount += m.length
}
const scanMs = Math.round(performance.now() - t1)

fs.rmSync(BENCH_DIR, { recursive: true, force: true })
console.log(JSON.stringify({ scenes: 120, loreCards: 80, totalWords, scannedWords, linkCount, genMs, scanMs }, null, 2))
