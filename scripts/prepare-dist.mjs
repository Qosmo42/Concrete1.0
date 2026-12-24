import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const dist = path.join(root, 'dist')
const publicDir = path.join(root, 'public')

fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })

for (const name of fs.readdirSync(publicDir)) {
  const from = path.join(publicDir, name)
  if (fs.statSync(from).isFile()) {
    fs.copyFileSync(from, path.join(dist, name))
  }
}
