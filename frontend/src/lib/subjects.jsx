// v11 Ilmova: the five BAC subjects and the Moroccan BAC branches, shared by every page.
// The current subject is remembered on the device; the student's branch lives on the server
// (PATCH /api/me/branch) so the mobile app and the web stay in sync.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { useAuth } from './auth'

const KEY = 'ilmova.subject'
export const SUBJECT_FALLBACK = [
  { slug: 'svt', name: 'Sciences de la Vie et de la Terre', short: 'SVT', name_ar: 'علوم الحياة والأرض', color: '#16A34A', icon: 'leaf' },
  { slug: 'math', name: 'Mathématiques', short: 'Maths', name_ar: 'الرياضيات', color: '#2563EB', icon: 'sigma' },
  { slug: 'pc', name: 'Physique-Chimie', short: 'PC', name_ar: 'الفيزياء والكيمياء', color: '#EA580C', icon: 'atom' },
  { slug: 'anglais', name: 'Anglais', short: 'English', name_ar: 'الإنجليزية', color: '#DB2777', icon: 'globe' },
  { slug: 'philo', name: 'Philosophie', short: 'Philo', name_ar: 'الفلسفة', color: '#7C3AED', icon: 'bulb' },
]
export const SUBJECT_EMOJI = { svt: '🧬', math: '∑', pc: '⚛️', anglais: '🌍', philo: '💡' }

const Ctx = createContext(null)

function readSaved() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('matiere')
    return fromUrl || localStorage.getItem(KEY) || 'svt'
  } catch { return 'svt' }
}

export function SubjectProvider({ children }) {
  const { user, refresh } = useAuth()
  const [subjects, setSubjects] = useState(SUBJECT_FALLBACK)
  const [branches, setBranches] = useState([])
  const [current, setCurrentState] = useState(readSaved)

  useEffect(() => {
    api.get('/api/subjects').then((d) => d.subjects?.length && setSubjects(d.subjects)).catch(() => {})
    api.get('/api/branches').then((d) => setBranches(d.branches || [])).catch(() => {})
  }, [user?.branch])

  const setCurrent = useCallback((slug) => {
    setCurrentState(slug)
    try { localStorage.setItem(KEY, slug) } catch { /* private mode */ }
  }, [])

  const setMyBranch = useCallback(async (branch) => {
    await api.patch('/api/me/branch', { branch })
    await refresh?.()
  }, [refresh])

  const value = useMemo(() => {
    const bySlug = Object.fromEntries(subjects.map((s) => [s.slug, s]))
    const branch = user?.branch || ''
    const branchRow = branches.find((b) => b.slug === branch)
    const mine = branchRow ? subjects.filter((s) => branchRow.subjects.includes(s.slug)) : subjects
    return {
      subjects, branches, bySlug, current: bySlug[current] ? current : 'svt', currentSubject: bySlug[current] || bySlug.svt || SUBJECT_FALLBACK[0],
      setCurrent, branch, branchRow, mySubjects: mine, setMyBranch,
    }
  }, [subjects, branches, current, setCurrent, user?.branch, setMyBranch])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSubjects() {
  const ctx = useContext(Ctx)
  if (ctx) return ctx
  const bySlug = Object.fromEntries(SUBJECT_FALLBACK.map((s) => [s.slug, s]))
  return { subjects: SUBJECT_FALLBACK, branches: [], bySlug, current: 'svt', currentSubject: bySlug.svt, setCurrent: () => {}, branch: '', mySubjects: SUBJECT_FALLBACK, setMyBranch: async () => {} }
}

/** Query-string fragment for the current subject: "subject=math". */
// eslint-disable-next-line react-refresh/only-export-components
export function subjectQuery(slug) {
  return slug ? `subject=${encodeURIComponent(slug)}` : ''
}

/** Row of subject chips. Changing it changes the subject used by the page (and remembered). */
export function SubjectSwitcher({ value, onChange, compact = false, only = null, label = 'Matière' }) {
  const { mySubjects, subjects, current, setCurrent } = useSubjects()
  const list = (only ? subjects.filter((s) => only.includes(s.slug)) : mySubjects.length ? mySubjects : subjects)
  const active = value ?? current
  const pick = (slug) => { setCurrent(slug); onChange?.(slug) }
  return (
    <div className={`subject-switcher ${compact ? 'compact' : ''}`} role="radiogroup" aria-label={label}>
      {list.map((s) => (
        <button key={s.slug} type="button" role="radio" aria-checked={active === s.slug}
          className={`subject-chip ${active === s.slug ? 'on' : ''}`} style={{ '--subject': s.color }} onClick={() => pick(s.slug)}>
          <span className="subject-chip-dot" aria-hidden="true">{SUBJECT_EMOJI[s.slug] || '•'}</span>
          {compact ? s.short || s.name : s.name}
        </button>
      ))}
    </div>
  )
}

/** Select for the student's BAC branch (saved on the account). */
export function BranchPicker({ inline = false }) {
  const { branches, branch, setMyBranch } = useSubjects()
  const { user } = useAuth()
  const [busy, setBusy] = useState(false)
  if (!user) return null
  const change = async (e) => {
    setBusy(true)
    try { await setMyBranch(e.target.value) } finally { setBusy(false) }
  }
  return (
    <label className={`branch-picker ${inline ? 'inline' : ''}`}>
      <span>Ma filière</span>
      <select className="input" value={branch} onChange={change} disabled={busy}>
        <option value="">— Choisir ma filière —</option>
        {['Sciences', 'Économie', 'Lettres'].map((track) => {
          const rows = branches.filter((b) => b.track === track)
          return rows.length ? (
            <optgroup key={track} label={track}>
              {rows.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
            </optgroup>
          ) : null
        })}
      </select>
    </label>
  )
}
