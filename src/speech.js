// 语音转文字：全在这台电脑上做，用 whisper.cpp。录音转完马上删掉，不留文件，不联网。
import { createWriteStream } from 'node:fs'
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { findBinary, runProcess } from './proc.js'
import { BadRequest, ROOT } from './store.js'

export const MAX_SECONDS = 300
const MAX_SIZE = 30 * 1024 * 1024

// 模型放在 models/ 里（ggml-*.bin），有好几个就用最大的，认得最准；也可以用环境变量指定
async function model() {
  if (process.env.ROUNDTABLE_WHISPER_MODEL) return process.env.ROUNDTABLE_WHISPER_MODEL
  const dir = join(ROOT, 'models'), found = []
  for (const f of await readdir(dir).catch(() => [])) {
    if (!/^ggml-.*\.bin$/.test(f)) continue
    const size = await stat(join(dir, f)).then(s => s.size, () => 0)
    if (size) found.push([size, join(dir, f)])
  }
  return found.sort((a, b) => b[0] - a[0])[0]?.[1] ?? null
}
async function tools() {
  const ffmpeg = findBinary('ffmpeg', { env: 'ROUNDTABLE_FFMPEG_BIN' }), whisper = findBinary('whisper-cli', { env: 'ROUNDTABLE_WHISPER_BIN' }), path = await model()
  return ffmpeg && whisper && path && { ffmpeg, whisper, path }
}
// 三样都齐了，网页才显示语音按钮
export const canListen = async () => Boolean(await tools())

let busy = false
export async function transcribe(stream, lang) {
  const t = await tools()
  if (!t) throw new BadRequest('语音输入还没装好，看说明里的「语音输入」')
  if (busy) throw new BadRequest('上一段录音还在转文字，稍等一下')
  busy = true
  const dir = await mkdtemp(join(tmpdir(), 'roundtable-voice-'))
  try {
    const raw = join(dir, 'in'), wav = join(dir, 'in.wav')
    let size = 0
    await pipeline(stream, async function* (chunks) {
      for await (const c of chunks) {
        if ((size += c.length) > MAX_SIZE) throw new BadRequest('录音太长，最多 5 分钟')
        yield c
      }
    }, createWriteStream(raw, { mode: 0o600 }))
    const cut = await runProcess({ bin: t.ffmpeg, args: ['-hide_banner', '-nostdin', '-i', raw, '-t', String(MAX_SECONDS), '-ac', '1', '-ar', '16000', '-af', 'volumedetect', '-y', wav], timeoutMs: 60_000 })
    if (cut.code !== 0) throw new BadRequest('这段录音读不出来，再录一次试试')
    // 没声音时模型会自己编出字来，先挡住
    const loud = Number(cut.stderr.match(/max_volume: (-?[\d.]+) dB/)?.[1] ?? -91)
    if (loud < -45) throw new BadRequest('没有听到声音，看看麦克风是不是选对了')
    const lines = [], zh = lang === 'zh'
    const done = await runProcess({
      bin: t.whisper, args: ['-m', t.path, '-l', zh ? 'zh' : 'auto', '-nt', '-np', ...(zh ? ['--prompt', '以下是普通话的句子，用简体中文，带标点。'] : []), '-f', wav],
      timeoutMs: 180_000, onLine: l => lines.push(l.trim()),
    })
    if (done.timedOut) throw new BadRequest('转文字太久了，录短一点再试')
    if (done.code !== 0) { console.error(done.stderr.trim().slice(-600)); throw new BadRequest('没能转成文字，详情见终端') }
    const text = tidy(lines)
    if (!text) throw new BadRequest('没有听清，再说一次试试')
    return { text }
  } finally {
    busy = false
    await rm(dir, { recursive: true, force: true })
  }
}

const HAN = /[\u3400-\u9fff]/
// 把几段拼起来；去掉 [音乐] 这类标注；中文旁边的半角标点换成全角
export function tidy(lines) {
  const parts = lines.map(l => l.replace(/^\s*[[(（【][^\])）】]*[\])）】]\s*$/, '').trim()).filter(Boolean)
  let text = ''
  for (const p of parts) text += text && !(HAN.test(text.at(-1)) || HAN.test(p[0]) || /[，。！？；：]$/.test(text)) ? ' ' + p : p
  const full = { ',': '，', '?': '？', '!': '！', ':': '：', ';': '；', '.': '。' }
  return text.replace(/(?<=[\u3400-\u9fff])\s*([,?!:;.])\s*/g, (_, c) => full[c]).trim()
}
