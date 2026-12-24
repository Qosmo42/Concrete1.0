// Where everything lives on disk, and the two file primitives the rest builds on:
// an atomic JSON write and an append-only JSONL log. Nothing here knows about BOSS.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

// ego-browser scripts cannot read env vars, so every entry point also accepts an
// explicit home; the env var is only a convenience for plain-node use.
export function dataHome(home) {
  return home || process.env.BOSS_JOB_AGENT_HOME || path.join(os.homedir(), '.boss-job-agent')
}

export function runDir(home, date) {
  if (!/^\d{8}$/.test(date)) throw new Error(`date must be YYYYMMDD, got "${date}"`)
  const dir = path.join(dataHome(home), 'runs', date)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function today(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`
}

export function readJSON(file, fallback) {
  if (!fs.existsSync(file)) {
    if (fallback !== undefined) return fallback
    throw new Error(`missing file: ${file}`)
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

// Write to a temp file in the same directory, then rename: a crash never leaves half a file.
export function writeJSON(file, value) {
  writeText(file, JSON.stringify(value, null, 2) + '\n')
}

export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, text)
  fs.renameSync(tmp, file)
}

export function appendLine(file, record) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.appendFileSync(file, JSON.stringify(record) + '\n')
}

// A torn last line (crash mid-append) is skipped rather than failing the whole read.
export function readLines(file) {
  if (!fs.existsSync(file)) return []
  const out = []
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* torn line */ }
  }
  return out
}

// Last record per key wins: logs are append-only, state is their fold.
export function latestBy(records, key) {
  const m = new Map()
  for (const r of records) m.set(r[key], r)
  return m
}

export function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex')
}
