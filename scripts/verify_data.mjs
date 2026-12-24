import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataPath = path.join(root, 'data', 'threads.json')
const publicDataPath = path.join(root, 'public', 'data', 'threads.json')
const publicRoot = path.join(root, 'public')
const VALID_TOPICS = new Set(['Policy', 'Legal', 'Reliability', 'Quality', 'Safety'])
const VALID_CATEGORIES = new Set(['Primary Source', 'Community Report'])
const fail = (message) => { console.error('✖ ' + message); process.exitCode = 1 }

if (!fs.existsSync(dataPath)) fail('Missing data/threads.json')
else {
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'))
  if (!data.schemaVersion || !/^\d+\.\d+\.\d+$/.test(data.schemaVersion)) fail('schemaVersion must be semver')
  if (!data.project?.name || !data.project?.tagline?.en || !data.project?.tagline?.zh) fail('project metadata is incomplete')
  if (!Array.isArray(data.threads) || data.threads.length < 10) fail('threads must contain verified exhibits')
  const ids = new Set()
  const exhibitNumbers = new Set()
  const bilingual = (value, label) => {
    if (!value || typeof value.en !== 'string' || !value.en.trim() || typeof value.zh !== 'string' || !value.zh.trim()) fail(label + ' must have non-empty en and zh fields')
  }
  for (const thread of data.threads || []) {
    if (!thread.id || ids.has(thread.id)) fail('duplicate or missing id: ' + thread.id)
    ids.add(thread.id)
    if (!thread.exhibitNumber || exhibitNumbers.has(thread.exhibitNumber)) fail('duplicate or missing exhibitNumber: ' + thread.exhibitNumber)
    exhibitNumbers.add(thread.exhibitNumber)
    if (!VALID_TOPICS.has(thread.topic)) fail('invalid topic on ' + thread.id + ': ' + thread.topic)
    if (!VALID_CATEGORIES.has(thread.category)) fail('invalid category on ' + thread.id + ': ' + thread.category)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(thread.date || '')) fail('invalid date on ' + thread.id + ': ' + thread.date)
    for (const field of ['subject', 'snippet', 'to']) bilingual(thread[field], thread.id + '.' + field)
    for (const lang of ['en', 'zh']) {
      if (!Array.isArray(thread.body?.[lang]) || !thread.body[lang].length || thread.body[lang].some((part) => typeof part !== 'string' || !part.trim())) fail(thread.id + '.body.' + lang + ' must be a non-empty string array')
    }
    if (!Array.isArray(thread.quotes) || !thread.quotes.length) fail(thread.id + '.quotes must be non-empty')
    if (!Array.isArray(thread.attachments) || !Array.isArray(thread.sourceUrls) || !thread.sourceUrls.length) fail(thread.id + ' attachments/sourceUrls invalid')
    for (const attachment of thread.attachments) {
      bilingual(attachment.label, thread.id + '.attachment.label')
      const resolved = path.resolve(publicRoot, attachment.path)
      if (!resolved.startsWith(publicRoot + path.sep) || !fs.existsSync(resolved)) fail('missing attachment: public/' + attachment.path)
    }
    for (const source of thread.sourceUrls) {
      if (typeof source.url !== 'string' || !/^https:\/\/\S+$/i.test(source.url)) fail('invalid https source URL: ' + thread.id)
      bilingual(source.label, thread.id + '.source.label')
    }
  }
  if (!fs.existsSync(publicDataPath)) fail('Missing public/data/threads.json')
  else if (fs.readFileSync(dataPath, 'utf8') !== fs.readFileSync(publicDataPath, 'utf8')) fail('public/data/threads.json must mirror data/threads.json')
  if (!process.exitCode) console.log('✓ data/threads.json: ' + data.threads.length + ' exhibits, 5-axis topics, bilingual fields, attachments, and HTTPS sources verified')
}
