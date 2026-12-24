// Every command the agent runs, as one function: run(command, options).
// bin/boss.js parses the command line into this; nothing else calls the stages directly.

import fs from 'node:fs'
import path from 'node:path'
import { runDir, today, readLines, latestBy, writeText, dataHome } from './store.js'
import { loadLedger, files, exportJDs, buildBatch, approve, ledgerPath } from './batch.js'
import { loadProfile, summarize } from './profile.js'
import * as pipeline from './pipeline.js'
import { inbox, readConversation, sendReply, Halt } from './boss/flows.js'
import { check, toHTML } from './resume.js'

const BROWSER = new Set(['preflight', 'scan', 'read', 'send', 'inbox', 'thread', 'reply', 'resume-pdf'])
// Commands that load BOSS pages. After a verification page, none of them runs again that day.
const ON_BOSS = new Set([...BROWSER].filter((c) => c !== 'resume-pdf'))

export const needsBrowser = (cmd) => BROWSER.has(cmd)

export async function run(cmd, o = {}, driver = null) {
  const home = dataHome(o.home)
  const date = o.date ?? today()
  const dir = () => runDir(home, date)
  if (!ON_BOSS.has(cmd)) return command(cmd, o, driver, home, dir)
  const risk = files(dir()).risk
  if (fs.existsSync(risk)) return { stop: 'risk-today', since: fs.readFileSync(risk, 'utf8') }
  let out
  try { out = await command(cmd, o, driver, home, dir) } catch (e) {
    if (!(e instanceof Halt)) throw e
    out = { stop: e.reason }
  }
  if (out?.stop === 'risk') writeText(risk, `${new Date().toISOString()} ${cmd}\n`)
  return out
}

async function command(cmd, o, driver, home, dir) {
  const profile = () => loadProfile(home)
  const budgetS = Number(o.budget ?? 480)

  switch (cmd) {
    case 'check':
      return summarize(profile())

    case 'preflight':
      return pipeline.preflight(driver)

    case 'scan':
      return pipeline.scan(driver, profile(), dir(), home, { budgetS })

    case 'read':
      return pipeline.read(driver, profile(), dir(), home, { budgetS, max: Number(o.max ?? Infinity) })

    case 'jds': {
      const p = profile()
      const rows = exportJDs(dir(), loadLedger(home), p.dedupe)
      return { jobs: rows.length, file: files(dir()).jds, greetings: files(dir()).greetings }
    }

    case 'batch':
      return buildBatch(dir(), loadLedger(home), profile())

    case 'approve':
      return { approved: approve(dir(), o.note) }

    case 'send':
      return pipeline.send(driver, profile(), dir(), home, { budgetS })

    case 'stop':
      writeText(files(dir()).stop, '')
      return { stop: files(dir()).stop }

    case 'resume':
      fs.rmSync(files(dir()).stop, { force: true })
      return { resumed: true }

    case 'status':
      return status(dir())

    case 'ledger':
      return ledgerTable(home, o.since)

    case 'inbox':
      return inbox(driver)

    case 'thread':
      return readConversation(driver, need(o.company, '--company'))

    case 'reply': {
      const text = fs.readFileSync(need(o.file, '--file'), 'utf8').trim()
      return sendReply(driver, need(o.company, '--company'), text)
    }

    case 'resume-check': {
      const r = check(fs.readFileSync(need(o.resume, '--resume'), 'utf8'), fs.readFileSync(need(o.jd, '--jd'), 'utf8'),
        { banned: profile().greeting.banned })
      return r
    }

    case 'resume-pdf': {
      const src = need(o.resume, '--resume')
      const out = o.out ?? src.replace(/\.md$/, '') + '.pdf'
      await driver.pdf(toHTML(fs.readFileSync(src, 'utf8')), path.resolve(out))
      return { pdf: path.resolve(out) }
    }

    default:
      throw new Error(`unknown command "${cmd}"`)
  }
}

function need(v, flag) {
  if (!v) throw new Error(`missing ${flag}`)
  return v
}

function status(dir) {
  const f = files(dir)
  const count = (rows, key) => rows.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] ?? 0) + 1 }), {})
  return {
    dir,
    jobs: readLines(f.jobs).filter((j) => j.jobId).length,
    reads: count([...latestBy(readLines(f.reads), 'jobId').values()], 'verdict'),
    batch: fs.existsSync(f.batch),
    approved: fs.existsSync(f.approved),
    sends: count([...latestBy(readLines(f.sends), 'jobId').values()], 'status'),
    stopFile: fs.existsSync(f.stop),
    riskToday: fs.existsSync(f.risk),
  }
}

// Markdown table of sent / contacted entries, for the person's own records.
function ledgerTable(home, since = '00000000') {
  const rows = readLines(ledgerPath(home)).filter((e) => (e.status === 'sent' || e.status === 'contacted') && e.date >= since)
  return ['| 日期 | 公司 | 岗位 | 状态 | 链接 |', '|---|---|---|---|---|',
    ...rows.map((e) => `| ${e.date} | ${e.company} | ${e.title ?? ''} | ${e.status === 'sent' ? '已投' : '之前沟通过'} | ${e.url ?? ''} |`)].join('\n')
}
