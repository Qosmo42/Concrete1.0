// Text-to-speech with the browser's built-in voices (free, offline on most devices).
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

const strip = (md) => (md || '').replace(/[#*_`>|]/g, ' ').replace(/\[(.*?)\]\(.*?\)/g, '$1').replace(/\s+/g, ' ').trim()

export function speak(text, lang = 'fr-FR', { rate = 1 } = {}) {
  if (!canSpeak()) return null
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(strip(text))
  u.lang = lang
  u.rate = rate
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith(lang.slice(0, 2)))
  if (voice) u.voice = voice
  window.speechSynthesis.speak(u)
  return u
}

export function stopSpeaking() { if (canSpeak()) window.speechSynthesis.cancel() }

// ---------------------------------------------------------------- v9.1 voice input (dictation)
// The browser's own speech recognition: free and keyless. Chrome/Edge/Android send the audio
// to their vendor's speech service; Safari uses Apple's; Firefox has none (button hidden).
const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null
export const canListen = () => !!Recognition

export const speechLangOf = (text) => (/[؀-ۿ]/.test(text || '') ? 'ar-SA' : 'fr-FR')

/** Start listening. onText(fullText, isFinal) is called as words arrive; returns a stop() function. */
export function listen(lang, { onText, onEnd, onError }) {
  if (!Recognition) return null
  const rec = new Recognition()
  rec.lang = lang
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 1
  rec.onresult = (e) => {
    let text = '', final = true
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript
      if (!e.results[i].isFinal) final = false
    }
    onText?.(text.trim(), final)
  }
  rec.onerror = (e) => onError?.(e.error === 'not-allowed' || e.error === 'service-not-allowed'
    ? 'Micro refusé : autorisez le micro pour ce site dans le navigateur.'
    : e.error === 'no-speech' ? 'Aucune voix détectée. Réessayez.' : e.error === 'network' ? 'Reconnaissance vocale indisponible (réseau).' : null)
  rec.onend = () => onEnd?.()
  try { rec.start() } catch { return null }
  return () => { try { rec.stop() } catch { /* already stopped */ } }
}
