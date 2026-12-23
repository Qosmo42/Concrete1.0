import { useEffect, useState } from 'react'
import { canSpeak, speak, stopSpeaking } from '../lib/speech'

/** "🔊 Écouter" button: reads text aloud with the browser voice. Hidden when unsupported. */
export default function ListenButton({ text, lang = 'fr-FR', label = 'Écouter', className = 'btn btn-sm' }) {
  const [on, setOn] = useState(false)
  useEffect(() => () => { if (on) stopSpeaking() }, [on])
  if (!canSpeak() || !text) return null
  const toggle = () => {
    if (on) { stopSpeaking(); setOn(false); return }
    const u = speak(text, lang)
    if (u) { setOn(true); u.onend = () => setOn(false); u.onerror = () => setOn(false) }
  }
  return <button type="button" className={className} onClick={toggle} aria-pressed={on}>{on ? '⏹ Arrêter' : `🔊 ${label}`}</button>
}
