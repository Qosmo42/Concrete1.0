import { parseSync } from 'rolldown/experimental'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const frozen = 'tests/validated-model.json'
const digest = (node) =>
  createHash('sha256')
    .update(JSON.stringify(node, (k, v) => (['start', 'end', 'raw'].includes(k) ? undefined : v)))
    .digest('hex')
function signatures(src) {
  const { program, errors } = parseSync('model.ts', src)
  assert.deepEqual(errors, [])
  const methods = {}
  for (const decl of program.body.map((e) => e.declaration)) {
    if (!['History', 'ScoreDocument'].includes(decl?.id?.name)) continue
    for (const method of decl.body.body) {
      if (method.type !== 'MethodDefinition' || method.accessibility === 'private') continue
      const name = decl.id.name + '.' + method.key.name
      methods[name] = {
        signature: digest({ ...method, value: { ...method.value, body: null } }),
        implementation: digest(method.value.body),
      }
    }
  }
  return methods
}
const baseline = '80ef19b'
if (process.argv[2] === '--verify-origin' || process.argv[2] === '--freeze-origin') {
  const get = (...args) => execFileSync('git', ['-C', '../web', ...args], { encoding: 'utf8' })
  const commit = get('rev-parse', baseline).trim()
  const source = get('show', commit + ':src/editor/sdk/model.ts')
  const snapshot = {
    commit,
    sourceSHA256: createHash('sha256').update(source).digest('hex'),
    methods: signatures(source),
  }
  if (process.argv[2] === '--freeze-origin')
    writeFileSync(frozen, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' })
  assert.deepEqual(snapshot, JSON.parse(readFileSync(frozen)))
}
const before = JSON.parse(readFileSync(frozen))
const after = signatures(readFileSync('packages/core/src/model.ts', 'utf8'))
const changed = []
for (const [name, hashes] of Object.entries(before.methods)) {
  assert.equal(after[name]?.signature, hashes.signature, name + ' missing or API changed')
  if (after[name].implementation !== hashes.implementation) changed.push(name)
}
console.log(
  'Validated model',
  before.commit.slice(0, 7),
  Object.keys(before.methods).length,
  'original public methods and getters. Changed bodies:',
  changed,
)
// Any new divergence must have a corresponding regression case and rationale.
assert.deepEqual(changed, [
  'History.execute',
  'History.undo',
  'History.redo',
  'History.clear',
  'ScoreDocument.fromXML',
  'ScoreDocument.fromDocument',
  'ScoreDocument.smartLyricMatch', // Preserve verses and respect tied notes in the active voice.
  'ScoreDocument.changeMeterRange', // Restore the meter after a one-bar override at the end (studio/systems).
  'ScoreDocument.deleteMeasure', // Retain score headers when deleting bar one.
  'ScoreDocument.setPitch', // Accidental display follows the active key (studio/systems).
  'ScoreDocument.toggleOrnament',
  'ScoreDocument.replaceOrnament',
  'ScoreDocument.toggleConnection', // Pair across barlines without crossing voices (browser).
  'ScoreDocument.setChordMark', // Use the active key for degree labels.
  'ScoreDocument.toggleChordDegree', // Keep the selected diatonic spelling across key changes.
])
