// 语音输入：点一下开始录，再点一下停，字放进输入框光标的位置。不会自动发送。
import { english, statusText, tr } from './i18n.js'

const MAX = 300 // 秒

export function createVoice({ notice }) {
  let on = false, now = null // now：正在录或正在转的这一次
  const label = b => {
    const mine = now?.key === b.dataset.mic, s = mine && now.state === 'on' ? Math.round((Date.now() - now.at) / 1000) : 0
    b.dataset.state = mine ? now.state : ''
    b.disabled = Boolean(now) && (!mine || now.state === 'busy')
    b.textContent = !mine ? tr('语音') : now.state === 'on' ? `${tr('说完了')} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : tr('正在转文字')
    b.setAttribute('aria-label', !mine ? tr('语音输入') : b.textContent)
    b.title = !mine ? tr('点一下开始说，再点一下停。在这台电脑上转成文字，录音不保存') : ''
  }
  const draw = () => { for (const b of document.querySelectorAll('[data-mic]')) label(b) }
  const end = () => { clearInterval(now?.timer); now?.stream?.getTracks().forEach(t => t.stop()); now = null; draw() }

  async function start(key) {
    notice('')
    const mine = now = { key, state: 'busy' }
    draw()
    let stream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch (err) {
      end()
      return notice(err.name === 'NotFoundError' ? tr('没有找到麦克风') : tr('用不了麦克风。在浏览器地址栏左边的图标里允许使用麦克风，再试一次'))
    }
    const rec = new MediaRecorder(stream), chunks = []
    Object.assign(mine, { stream, rec, state: 'on', at: Date.now() })
    rec.ondataavailable = e => chunks.push(e.data)
    rec.onstop = () => send(mine, new Blob(chunks))
    rec.start()
    mine.timer = setInterval(() => { if (Date.now() - mine.at > MAX * 1000) stop(); else draw() }, 500)
    draw()
  }
  function stop() {
    if (now?.state !== 'on') return
    clearInterval(now.timer)
    now.state = 'busy'
    now.rec.stop()
    now.stream.getTracks().forEach(t => t.stop())
    draw()
  }
  async function send(mine, blob) {
    try {
      const res = await fetch(`/api/transcribe?lang=${english ? 'en' : 'zh'}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: blob })
      const data = await res.json()
      if (!res.ok) throw new Error(statusText(data.error) || tr('出错了'))
      put(mine.key, data.text)
    } catch (err) { notice(err instanceof TypeError ? tr('连不上 Roundtable，请看看终端里它是否还在运行') : err.message) } finally { end() }
  }
  function put(key, words) {
    const box = document.querySelector(`textarea[data-attach="${CSS.escape(key)}"]`)
    if (!box || !box.offsetParent) return notice(`${tr('页面换了，刚才说的话没地方放：')}${words}`)
    const { selectionStart: a, selectionEnd: b, value } = box
    const gap = a && /[\w,.!?]$/.test(value.slice(0, a)) && /^\w/.test(words) ? ' ' : ''
    box.setRangeText(gap + words, a, b, 'end')
    box.focus()
    box.dispatchEvent(new Event('input', { bubbles: true }))
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-mic]')
    if (!b) return
    if (now) { if (now.key === b.dataset.mic) stop() } else start(b.dataset.mic)
  })
  return {
    // 电脑上没装转文字的工具、或者是从别的设备打开的，就不显示
    allow(ok) { on = Boolean(ok && navigator.mediaDevices && globalThis.MediaRecorder) },
    button: key => on ? `<button type="button" class="mic" data-mic="${key}" data-state=""></button>` : '',
    draw,
  }
}
