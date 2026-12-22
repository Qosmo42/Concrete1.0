import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
for (const name of ['core', 'react', 'studio']) {
  const dir = 'packages/' + name + '/'
  const manifest = JSON.parse(read(dir + 'package.json'))
  assert.equal(manifest.name, '@voxsplit/score-' + name)
  assert.equal(manifest.license, name === 'studio' ? 'SEE LICENSE IN LICENSE' : 'Apache-2.0')
  if (name === 'studio') assert.match(read(dir + 'LICENSE'), /VoxSplit Score Studio 社区及商业许可/)
  else assert.equal(read(dir + 'LICENSE'), read('LICENSE'))
  assert.match(read(dir + 'NOTICE'), /杨树云科技（深圳）有限责任公司/)
}
