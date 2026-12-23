// Lets a student attach an image (photo of an exercise, graph, diagram) or a PDF to ONE question.
// Files are uploaded right away so the text extraction / preparation runs while they type.
import { forwardRef, useImperativeHandle, useRef } from 'react'
import { api } from '../lib/api'

const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,.pdf,.jpg,.jpeg,.png,.webp'
const MAX_FILES = 3
const MAX_MB = 10

const METHOD = {
  pdf_text: 'texte extrait',
  vision: 'analyse visuelle',
  'vision+ocr': 'analyse visuelle + OCR',
  ocr: 'OCR',
}

export function AttachmentChips({ files, onRemove }) {
  if (!files.length) return null
  return (
    <div className="att-chips">
      {files.map((f, i) => (
        <div key={f.localId || f.att?.id || i} className={`att-chip ${f.status}`}>
          {f.att?.preview ? <img src={f.att.preview} alt="" /> : <span className="att-icon" aria-hidden="true">{(f.att?.kind || f.kind) === 'image' ? '🖼️' : '📄'}</span>}
          <div className="att-meta">
            <strong>{f.att?.filename || f.name}</strong>
            <span className="faint">
              {f.status === 'uploading' && 'Préparation…'}
              {f.status === 'error' && <span style={{ color: 'var(--red)' }}>{f.error}</span>}
              {f.status === 'ready' && (
                <>
                  {f.att.kind === 'pdf' ? `${f.att.pages} p. · ` : ''}
                  {METHOD[f.att.method] || f.att.method}
                </>
              )}
            </span>
          </div>
          {onRemove && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRemove(f.localId)} aria-label={`Retirer ${f.att?.filename || f.name}`}>✕</button>
          )}
        </div>
      ))}
    </div>
  )
}

const AttachmentPicker = forwardRef(function AttachmentPicker({ files, setFiles, disabled }, ref) {
  const input = useRef(null)

  const add = (list) => {
    const room = MAX_FILES - files.length
    ;[...list].slice(0, Math.max(0, room)).forEach(async (file) => {
      const localId = crypto.randomUUID()
      const kind = file.type === 'application/pdf' ? 'pdf' : 'image'
      if (file.size > MAX_MB * 1024 * 1024) {
        setFiles((f) => [...f, { localId, name: file.name, kind, status: 'error', error: `Plus de ${MAX_MB} Mo` }])
        return
      }
      setFiles((f) => [...f, { localId, name: file.name, kind, status: 'uploading' }])
      const fd = new FormData()
      fd.append('file', file)
      try {
        const { attachment } = await api.upload('/api/chat/attachments', fd)
        setFiles((f) => f.map((x) => (x.localId === localId ? { ...x, status: 'ready', att: attachment } : x)))
      } catch (err) {
        setFiles((f) => f.map((x) => (x.localId === localId ? { ...x, status: 'error', error: err.message } : x)))
      }
    })
  }
  useImperativeHandle(ref, () => ({ add }))

  return (
    <>
      <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => input.current?.click()}
        disabled={disabled || files.length >= MAX_FILES}
        title="Joindre une image (JPG, PNG, WEBP) ou un PDF — utilisé pour cette question uniquement"
      >
        📎 Joindre
      </button>
    </>
  )
})

export default AttachmentPicker
