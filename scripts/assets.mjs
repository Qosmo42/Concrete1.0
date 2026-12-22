import { existsSync, readFileSync, unlinkSync } from 'node:fs'
const old = 'packages/studio/dist/Bravura.woff2'
if (
  existsSync(old) &&
  readFileSync(old).equals(readFileSync('node_modules/@coderline/alphatab/dist/font/Bravura.woff2'))
)
  unlinkSync(old)
import { copyFileSync as copy } from 'node:fs'
for (const name of ['core', 'react', 'studio'])
  for (const file of ['LICENSE', 'NOTICE'])
    if (name !== 'studio' || file !== 'LICENSE') copy(file, 'packages/' + name + '/' + file)
copy('packages/react/src/style.css', 'packages/react/dist/style.css')
copy('packages/studio/src/style.css', 'packages/studio/dist/style.css')
copy('packages/studio/fonts/VoxScoreSymbols.woff2', 'packages/studio/dist/VoxScoreSymbols.woff2')
