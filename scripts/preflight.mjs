import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const badPaths =
  /(^|\/)(?:\.env(?:\.|$)|node_modules\/|dist\/|artifacts\/|data\/|credentials|.*\.(?:jpg|png|pem|key|sqlite|log|tgz)$)/i
// Only reviewed workspace screenshots are publishable. Reject every other image.
const reviewed = JSON.parse(readFileSync('docs/guide-images/approved.json', 'utf8'))
function allowedPath(path, oid) {
  if (!badPaths.test(path)) return true
  const file = /^docs\/guide-images\/([a-z-]+\.png)$/.exec(path)?.[1]
  if (!file || !reviewed[file]) return false
  const bytes = oid ? execFileSync('git', ['cat-file','blob',oid]) : readFileSync(path)
  return createHash('sha256').update(bytes).digest('hex') === reviewed[file]
}
const secrets =
  /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[a-zA-Z0-9]{30,}|npm_[a-zA-Z0-9]{30,}|glpat-[a-zA-Z0-9_-]{20,}|AKIA[A-Z0-9]{16}|\/Users\/[^/\s]+\/Downloads\/)/
const objects = git('rev-list', '--objects', '--all').trim().split('\n')
let checked = 0
for (const row of objects) {
  const [oid, ...rest] = row.split(' ')
  const name = rest.join(' ')
  assert(allowedPath(name, oid), 'Review path ' + name)
  const type = git('cat-file', '-t', oid).trim()
  if (type === 'blob' || type === 'commit') {
    assert(!secrets.test(git('cat-file', '-p', oid)), 'Review ' + oid)
    checked++
  }
}
const tracked = git('ls-files').trim().split('\n')
const roots =
  /^(?:(?:apps\/playground|packages\/(?:studio|core|react)|scripts|examples|tests|docs|\.github\/(?:workflows|ISSUE_TEMPLATE)|\.gitlab\/(?:issue_templates|merge_request_templates))\/|(?:\.github\/pull_request_template\.md|\.gitignore|\.gitlab-ci.yml|[\w.-]+\.md|LICENSE|NOTICE|package(?:-lock)?\.json|tsconfig\.json)$)/
for (const path of tracked) {
  assert(roots.test(path) && allowedPath(path), 'Review ' + path)
  assert(!secrets.test(readFileSync(path, 'utf8')), 'Review ' + path)
}
const packages = ['core', 'react', 'studio'].map((name) => {
  const { version } = JSON.parse(readFileSync('packages/' + name + '/package.json', 'utf8'))
  return 'voxsplit-score-' + name + '-' + version + '.tgz'
})
const checksums = {}
for (const dir of ['apps/playground/dist', 'artifacts']) {
  for (const file of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || (dir === 'artifacts' && !packages.includes(file.name))) continue
    const path = file.parentPath + '/' + file.name
    const data = readFileSync(path)
    if (path.endsWith('.tgz')) {
      const content = execFileSync('tar', ['-xOzf', path], { maxBuffer: 64 * 1024 * 1024 })
      assert(!secrets.test(content.toString()), path)
    } else assert(!secrets.test(data.toString()), path)
    checksums[path] = createHash('sha256').update(data).digest('hex')
  }
}
assert(Object.keys(checksums).some((x) => x.endsWith('NOTICES.txt')))
assert(Object.keys(checksums).filter((x) => x.endsWith('.tgz')).length === 3)
const result = { commit: git('rev-parse', 'HEAD').trim(), checked, tracked: tracked.length, checksums }
writeFileSync('artifacts/preflight.json', JSON.stringify(result, null, 2))
console.log('Checked Git objects', checked, 'files', tracked.length, 'artifacts', Object.keys(checksums).length)
