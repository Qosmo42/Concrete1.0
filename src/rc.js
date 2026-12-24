'use strict'
const path = require('node:path')
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const { requireFile } = require('./safety')

function rcInfo(t, o) {
  if (!o.readLatexmkrc) return
  for (const name of ['.latexmkrc', 'latexmkrc']) {
    const file = path.join(t.cwd, name)
    if (!fs.existsSync(file)) continue
    requireFile(o.workspaceFolder, file)
    const real = fs.realpathSync(file)
    const content = fs.readFileSync(real)
    const digest = createHash('sha256')
      .update(JSON.stringify([fs.realpathSync(t.cwd), real]))
      .update('\0')
      .update(content)
      .digest('hex')
    return { file, real, digest, content }
  }
}
async function authorize(plan, state, manual, ask, log) {
  const allowed = new Set(state.get('approvedRc', []))
  const once = new Set()
  for (const { target, options } of plan.order) {
    delete options.approvedRc
    const info = rcInfo(target, options)
    if (!info) continue
    if (!allowed.has(info.digest) && !once.has(info.digest)) {
      const answer = manual ? await ask(info.file) : 'skip'
      if (answer === 'cancel') throw Error('Build canceled.')
      if (answer === 'always') {
        allowed.add(info.digest)
        await state.update('approvedRc', [...allowed])
      } else if (answer === 'once') once.add(info.digest)
      else {
        log('Skipped unapproved configuration ' + info.file + '. Build manually to review it.')
        continue
      }
    }
    options.approvedRc = info.digest
  }
}
function approvedInfo(t, o) {
  if (!o.approvedRc) return
  const info = rcInfo(t, o)
  if (info?.digest !== o.approvedRc)
    throw Error('latexmkrc has changed. Review it again before building.')
  return info
}
// Pass latexmk the exact bytes that were approved, even if the project file
// changes between validation and the child reading its arguments.
function snapshot(t, o) {
  const info = approvedInfo(t, o)
  if (!info) return
  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'retex-rc-'))
  const file = path.join(temp, path.basename(info.file))
  const dispose = () => fs.rmSync(temp, { recursive: true, force: true })
  try {
    fs.writeFileSync(file, info.content, { mode: 0o600, flag: 'wx' })
    return { file, dispose }
  } catch (e) {
    dispose()
    throw e
  }
}
function approvedFile(t, o) {
  return approvedInfo(t, o)?.real
}
module.exports = { authorize, approvedFile, rcInfo, snapshot }
