export type SpeechStatus = {
  speaking: boolean
  phrase: string | null
  available: boolean
  hint: string | null
}

type SpeakOptions = {
  rate?: number
  enabled?: boolean
  onEnd?: () => void
}

type Listener = (status: SpeechStatus) => void

const listeners = new Set<Listener>()

let voices: SpeechSynthesisVoice[] = []
let voicesReady = false
let currentUtterance: SpeechSynthesisUtterance | null = null
let speakTimer: number | null = null
let generation = 0
let status: SpeechStatus = {
  speaking: false,
  phrase: null,
  available: typeof window !== 'undefined' ? Boolean(window.speechSynthesis) : false,
  hint: null,
}

function emit(): void {
  for (const listener of listeners) listener(status)
}

function setStatus(patch: Partial<SpeechStatus>): void {
  status = { ...status, ...patch }
  emit()
}

function synth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null
  return window.speechSynthesis
}

function refreshVoices(): void {
  const engine = synth()
  if (!engine) return
  voices = engine.getVoices()
  if (voices.length > 0) voicesReady = true
}

const PREFERRED_VOICE =
  /samantha|karen|moira|tessa|fiona|victoria|allison|ava|susan|nicky|siri|google us english|google uk english female|microsoft (aria|jenny|ana|michelle|sonia|libby)|female|woman/i
const AVOID_VOICE =
  /male|man\b|daniel|david|alex|fred|tom|arthur|aaron|gordon|james|mark|rishi|oliver|lee|ralph|bruce|junior|albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|pipe organ|trinoids|whisper|zarvox|novelty/i

function scoreVoice(voice: SpeechSynthesisVoice): number {
  const name = voice.name
  const lang = voice.lang.toLowerCase()
  if (!lang.startsWith('en')) return -100
  let score = 10
  if (lang.startsWith('en-us')) score += 8
  else if (lang.startsWith('en-gb') || lang.startsWith('en-au') || lang.startsWith('en-ie')) score += 4
  if (PREFERRED_VOICE.test(name)) score += 20
  if (AVOID_VOICE.test(name)) score -= 30
  if (/premium|enhanced|neural|natural/i.test(name)) score += 6
  if (voice.default) score += 1
  return score
}

function pickEnglishVoice(): SpeechSynthesisVoice | undefined {
  refreshVoices()
  const ranked = [...voices].sort((left, right) => scoreVoice(right) - scoreVoice(left))
  return ranked.find((voice) => scoreVoice(voice) > 0) ?? ranked[0]
}

function deliveryFor(text: string, rate: number): { rate: number; pitch: number } {
  const slow = rate <= 0.8
  const cheerful = /good job|great job|hi,? ski|yay|you did it|proud/i.test(text)
  if (slow) return { rate, pitch: 1.12 }
  if (cheerful) return { rate: Math.max(rate, 0.98), pitch: 1.28 }
  return { rate: Math.max(rate, 0.94), pitch: 1.22 }
}

function clearSpeakTimer(): void {
  if (speakTimer !== null) {
    window.clearTimeout(speakTimer)
    speakTimer = null
  }
}

function unavailableHint(): string {
  return 'This browser cannot read words aloud. Check that the device is not muted, then tap the speaker again.'
}

export function getSpeechStatus(): SpeechStatus {
  return status
}

export function subscribeSpeech(listener: Listener): () => void {
  listeners.add(listener)
  listener(status)
  return () => {
    listeners.delete(listener)
  }
}

export function prepareSpeech(): void {
  const engine = synth()
  if (!engine) {
    setStatus({ available: false, hint: unavailableHint() })
    return
  }
  refreshVoices()
  if (voicesReady) return
  engine.addEventListener('voiceschanged', () => {
    refreshVoices()
  })
}

export function unlockSpeech(): void {
  const engine = synth()
  if (!engine) {
    setStatus({ available: false })
    return
  }
  refreshVoices()
  if (engine.paused) engine.resume()
}

function speakNow(text: string, rate: number, token: number, onEnd?: () => void): void {
  const engine = synth()
  if (!engine || token !== generation) return

  const utterance = new SpeechSynthesisUtterance(text)
  const voice = pickEnglishVoice()
  const delivery = deliveryFor(text, rate)
  utterance.rate = delivery.rate
  utterance.pitch = delivery.pitch
  utterance.volume = 1
  if (voice) {
    utterance.voice = voice
    utterance.lang = voice.lang
  } else {
    utterance.lang = 'en-US'
  }

  currentUtterance = utterance
  setStatus({ speaking: true, phrase: text, available: true, hint: null })

  utterance.onstart = () => {
    if (token !== generation) return
    setStatus({ speaking: true, phrase: text, hint: null })
  }

  utterance.onend = () => {
    if (token !== generation) return
    currentUtterance = null
    setStatus({ speaking: false, phrase: null })
    onEnd?.()
  }

  utterance.onerror = (event) => {
    if (token !== generation) return
    currentUtterance = null
    const error = event.error
    if (error === 'interrupted' || error === 'canceled') {
      setStatus({ speaking: false, phrase: null })
      return
    }
    setStatus({
      speaking: false,
      phrase: null,
      hint: unavailableHint(),
    })
    onEnd?.()
  }

  if (engine.paused) engine.resume()
  engine.speak(utterance)

  window.setTimeout(() => {
    if (token !== generation) return
    if (!engine.speaking && !engine.pending && status.speaking && status.phrase === text) {
      setStatus({
        speaking: false,
        phrase: null,
        hint: voices.length === 0 ? unavailableHint() : status.hint,
      })
      onEnd?.()
    }
  }, 700)
}

export function speak(text: string, options?: SpeakOptions): void {
  if (options?.enabled === false) return
  const phrase = text.trim()
  if (!phrase) return

  const engine = synth()
  if (!engine) {
    setStatus({ available: false, speaking: false, phrase: null, hint: unavailableHint() })
    return
  }

  unlockSpeech()
  clearSpeakTimer()
  const token = ++generation
  const rate = options?.rate ?? 0.96
  const needsGap = engine.speaking || engine.pending || Boolean(currentUtterance)

  const start = () => speakNow(phrase, rate, token, options?.onEnd)

  if (needsGap) {
    engine.cancel()
    currentUtterance = null
    speakTimer = window.setTimeout(() => {
      speakTimer = null
      start()
    }, 80)
    return
  }

  start()
}

export function stopSpeech(): void {
  const engine = synth()
  generation += 1
  clearSpeakTimer()
  currentUtterance = null
  if (engine) engine.cancel()
  setStatus({ speaking: false, phrase: null })
}
