// Notification sounds synthesised with the Web Audio API (no audio files, nothing downloaded).
// Browsers refuse to play sound before the person has interacted with the page: we never force it.
let ctx = null
const KEY = 'svt.sound'

export const SOUND_LABELS = { default: 'Par défaut', chime: 'Carillon', pop: 'Pop', bell: 'Cloche', drop: 'Goutte', none: 'Silencieux' }
const TONES = {
  default: [[880, 0, 0.12], [1320, 0.11, 0.16]],
  chime: [[1046, 0, 0.25], [1318, 0.12, 0.25], [1568, 0.24, 0.35]],
  pop: [[620, 0, 0.07]],
  bell: [[1760, 0, 0.6], [2637, 0, 0.4]],
  drop: [[1400, 0, 0.09, 500]],
  ring: [[440, 0, 0.4], [480, 0, 0.4], [440, 0.6, 0.4], [480, 0.6, 0.4]],
  video: [[523, 0, 0.25], [659, 0.25, 0.25], [784, 0.5, 0.35]],
}

export function soundSettings() {
  try { return { volume: 0.6, silent: false, message: 'default', notification: 'chime', call: 'ring', video: 'video', ...JSON.parse(localStorage.getItem(KEY) || '{}') } }
  catch { return { volume: 0.6, silent: false, message: 'default', notification: 'chime', call: 'ring', video: 'video' } }
}
export function saveSoundSettings(s) { localStorage.setItem(KEY, JSON.stringify(s)) }

export function playTone(name = 'default', { force = false } = {}) {
  const s = soundSettings()
  if ((!force && s.silent) || name === 'none' || !TONES[name]) return false
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    if (ctx.state !== 'running' && !force) return false          // autoplay blocked: stay silent
    const now = ctx.currentTime
    for (const [freq, at, len, glideTo] of TONES[name]) {
      const osc = ctx.createOscillator(); const gain = ctx.createGain()
      osc.type = 'sine'; osc.frequency.setValueAtTime(freq, now + at)
      if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, now + at + len)
      gain.gain.setValueAtTime(0.0001, now + at)
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, s.volume * 0.25), now + at + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + len)
      osc.connect(gain).connect(ctx.destination); osc.start(now + at); osc.stop(now + at + len + 0.05)
    }
    return true
  } catch { return false }
}
