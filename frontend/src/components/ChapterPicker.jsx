import { useFetch } from '../lib/useFetch'
import { useSubjects } from '../lib/subjects'

/** <select> of all published chapters, grouped by programme unit. Value is a chapter id or ''. */
export default function ChapterPicker({ value, onChange, allLabel = 'Tout le programme', id = 'chapter-picker', subject = null }) {
  const { current } = useSubjects()
  const { data } = useFetch(`/api/programme?subject=${subject || current}`)
  const units = data?.units || []
  const others = data?.other_chapters || []
  return (
    <select id={id} className="select" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label="Chapitre">
      <option value="">{allLabel}</option>
      {units.map((u) => (
        <optgroup key={u.id} label={`Unité ${u.position > 1000 ? u.position % 1000 : u.position} · ${u.title}`}>
          {u.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </optgroup>
      ))}
      {others.length > 0 && (
        <optgroup label="Autres chapitres">
          {others.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </optgroup>
      )}
    </select>
  )
}
