// "Nucléo", the Ilmova mascot: an original little cell character that follows the student on every
// page, gives a tip about the page, and reacts to events (focus session finished or broken, etc.).
// Any page can make it speak: window.dispatchEvent(new CustomEvent('svt:mascot', { detail: { mood, text } }))
// Tips are written in advance (no AI call, nothing sent anywhere). It can be hidden; Paramètres brings it back.
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

export const MASCOT_KEY = 'svt.mascot.off'
export const mascotHidden = () => localStorage.getItem(MASCOT_KEY) === '1'
export const setMascotHidden = (v) => {
  if (v) localStorage.setItem(MASCOT_KEY, '1'); else localStorage.removeItem(MASCOT_KEY)
  window.dispatchEvent(new Event('svt:mascot-toggle'))
}

const TIPS = [
  ['/app/atelier-scientifique', ['Un graphe au BAC : titre, axes avec grandeurs et unités, échelle régulière. Le traceur fait tout ça pour toi !', 'Coupe géologique : une faille est plus récente que les couches qu’elle recoupe (principe de recoupement).']],
  ['/app/laboratoire/protocoles', ['Avant une expérience : un problème, une hypothèse, un témoin. Sans témoin, pas de conclusion !']],
  ['/app/manipulations', ['Ici c’est toi qui manipules ! Essaie d’oublier une étape exprès : je t’explique ce qui change.', 'Extraction de l’ADN : le détergent ouvre les membranes, le sel regroupe l’ADN, l’alcool le fait précipiter.']],
  ['/app/outils', ['Les arbres généalogiques tombent souvent au BAC : élimine les modes un par un, avec une preuve pour chacun.', 'χ² : compare toujours ta valeur au seuil du tableau, avec le bon nombre de degrés de liberté.']],
  ['/app/objectifs', ['Choisis ce que tu construis, lance le minuteur… et range ton téléphone. Je surveille ta construction 😉']],
  ['/app/qcm', ['Lis toutes les propositions avant de cocher : au BAC, plusieurs peuvent être justes.']],
  ['/app/exercices', ['Commence par souligner les verbes de la consigne : « décrire », « expliquer », « déduire » n’attendent pas la même réponse.']],
  ['/app/bac', ['Fais un sujet complet en temps réel une fois par semaine : c’est le meilleur entraînement.']],
  ['/app/cours', ['Après chaque leçon, ferme-la et essaie de réciter le résumé : c’est la récupération active.']],
  ['/app/flashcards', ['Dis la réponse à voix haute avant de retourner la carte : tu retiendras mieux.']],
  ['/app/messages', ['Une question pour ton prof ? Envoie un vocal, c’est plus rapide qu’un long message.']],
  ['/app/matieres', ['Choisis ta filière : je ne te montre que les chapitres de ton BAC.', 'Commence par la matière où ta maîtrise est la plus basse : c’est là que chaque point compte.']],
  ['/app/tableaux', ['Ouvre 🧰 Kits : repère, courbe de f(x), circuit RC, cellule, carte conceptuelle… en un clic.']],
  ['/app/classes', ['Les devoirs de ta classe apparaissent aussi sur ton accueil.']],
  ['/app/atelier', ['Analyse de document : décris d’abord (valeurs, unités), puis explique, puis conclus.']],
  ['/app/assistant', ['L’assistant IA peut se tromper : vérifie toujours avec ton cours.']],
  ['/app/laboratoire', ['Fais tourner le modèle 3D et retrouve chaque structure sans regarder la légende.']],
  ['/app', ['Salut ! Je suis Nucléo ✨, ton compagnon Ilmova. Un objectif simple aujourd’hui : une leçon, un QCM, une session de concentration.', 'Petit défi : 20 minutes de concentration sur ta matière la plus faible, et je te prépare un QCM juste après ?']],
]
const sectionOf = (path) => TIPS.find(([p]) => path === p || path.startsWith(p + '/') || (p !== '/app' && path.startsWith(p)))?.[0] || '/app'
const tipFor = (path) => {
  const hit = TIPS.find(([p]) => path === p || path.startsWith(p + '/') || (p !== '/app' && path.startsWith(p)))
  const list = hit ? hit[1] : TIPS.at(-1)[1]
  return list[Math.floor(Math.random() * list.length)]
}

function Face({ mood }) {
  const mouth = { happy: 'M40,62 q10,9 20,0', party: 'M38,60 q12,14 24,0 z', sad: 'M41,66 q9,-7 18,0', talk: 'M44,62 q6,6 12,0 q-6,3 -12,0', idle: 'M42,62 q8,6 16,0' }[mood] || 'M42,62 q8,6 16,0'
  return (
    <svg viewBox="0 0 100 100" className="mascot-svg" aria-hidden="true">
      <defs>
        <radialGradient id="nucleo-body" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#a5f3fc" /><stop offset="60%" stopColor="#818cf8" /><stop offset="100%" stopColor="#6366f1" />
        </radialGradient>
      </defs>
      <g className="mascot-antenna">
        <path d="M50,20 C44,12 56,8 50,0" className="mascot-dna" />
        <path d="M50,20 C56,12 44,8 50,0" className="mascot-dna two" />
      </g>
      <circle cx="50" cy="56" r="36" fill="url(#nucleo-body)" />
      <circle cx="50" cy="56" r="36" className="mascot-membrane" />
      <circle cx="68" cy="40" r="7" className="mascot-nucleus" />
      <g className="mascot-eyes">
        <ellipse cx="38" cy="50" rx="5" ry={mood === 'sad' ? 4 : 6} className="mascot-eye" />
        <ellipse cx="62" cy="50" rx="5" ry={mood === 'sad' ? 4 : 6} className="mascot-eye" />
        <circle cx="39.5" cy="48" r="1.6" fill="#fff" /><circle cx="63.5" cy="48" r="1.6" fill="#fff" />
      </g>
      <circle cx="30" cy="62" r="4" className="mascot-cheek" /><circle cx="70" cy="62" r="4" className="mascot-cheek" />
      <path d={mouth} className="mascot-mouth" />
    </svg>
  )
}

export default function Mascot() {
  const { pathname } = useLocation()
  const [hidden, setHidden] = useState(mascotHidden)
  const [bubble, setBubble] = useState(null) // { text, mood }
  const [mood, setMood] = useState('idle')
  const timer = useRef(null)

  const say = (text, m = 'talk', ms = 9000) => {
    clearTimeout(timer.current)
    setBubble({ text }); setMood(m)
    timer.current = setTimeout(() => { setBubble(null); setMood('idle') }, ms)
  }
  useEffect(() => {
    const onToggle = () => setHidden(mascotHidden())
    const onEvent = (e) => say(e.detail?.text || '', e.detail?.mood || 'talk', 11000)
    window.addEventListener('svt:mascot-toggle', onToggle)
    window.addEventListener('svt:mascot', onEvent)
    return () => { window.removeEventListener('svt:mascot-toggle', onToggle); window.removeEventListener('svt:mascot', onEvent); clearTimeout(timer.current) }
  }, [])
  // a short tip when arriving on a page (not on every click: once per page per visit)
  const seen = useRef(new Set())
  useEffect(() => {
    const section = sectionOf(pathname)
    if (hidden || seen.current.has(section)) return undefined
    seen.current.add(section)
    // on a phone the bubble would cover the page: tips there come only when Nucléo is tapped
    if (window.matchMedia?.('(max-width: 720px)').matches) return undefined
    const id = setTimeout(() => say(tipFor(pathname), 'happy', 7000), 1200)
    return () => clearTimeout(id)
  }, [pathname, hidden])

  // out of the way where the screen bottom is used for typing (chat) or for a full-screen activity
  if (hidden || /^\/app\/messages\/\d/.test(pathname)) return null
  return (
    <div className={`mascot mood-${mood}`}>
      {bubble?.text && (
        <div className="mascot-bubble" role="status">
          <p>{bubble.text}</p>
          <div className="mascot-actions">
            {pathname !== '/app/objectifs' && <Link to="/app/objectifs" className="btn btn-sm" onClick={() => setBubble(null)}>⏱ Se concentrer</Link>}
            <button className="btn btn-sm btn-ghost" onClick={() => { setBubble(null); setMood('idle') }}>OK</button>
            <button className="btn btn-sm btn-ghost" onClick={() => setMascotHidden(true)} title="Vous pourrez le faire revenir dans Paramètres">Masquer Nucléo</button>
          </div>
        </div>
      )}
      <button className="mascot-btn" onClick={() => (bubble ? (setBubble(null), setMood('idle')) : say(tipFor(pathname), 'talk'))}
        aria-label={bubble ? 'Fermer le conseil de Nucléo' : 'Nucléo, la mascotte : un conseil pour cette page'}>
        <Face mood={mood} />
      </button>
      {mood === 'party' && <div className="mascot-confetti" aria-hidden="true">{[...Array(12)].map((_, i) => <i key={i} style={{ '--i': i }} />)}</div>}
    </div>
  )
}
