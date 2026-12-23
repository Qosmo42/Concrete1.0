import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

export function ContentEditor<TCategory extends string, TStatus extends string>({
  entry,
  category,
  categories,
  statuses,
  close,
  save,
  remove,
  primary,
  secondary,
  iconButton,
  renderIcon,
}: {
  entry: { id: number; title: string; category: TCategory; status: TStatus } | null
  category: TCategory
  categories: readonly { label: TCategory }[]
  statuses: readonly { label: TStatus }[]
  close: () => void
  save: (title: string, category: TCategory, status: TStatus) => void
  remove: (id: number) => void
  primary: string
  secondary: string
  iconButton: string
  renderIcon: (name: 'close', size?: number) => ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const title = String(data.get('title')).trim()
    if (title) save(title, data.get('category') as TCategory, data.get('status') as TStatus)
  }

  const field = 'min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm font-normal'

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-[455px] rounded-2xl border border-line bg-white p-6 text-ink shadow-xl backdrop:bg-[#211a3b]/55"
      aria-labelledby="entry-label"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="entry-label" className="text-xl font-bold">
          {entry ? 'Edit Content' : 'Add New Content'}
        </h2>
        <button type="button" aria-label="Close dialog" className={iconButton} onClick={close}>
          {renderIcon('close')}
        </button>
      </div>
      <p className="mb-4 text-sm text-muted">Changes are saved locally in your browser.</p>
      <form onSubmit={submit} className="grid gap-4">
        <label className="grid gap-1 text-sm font-semibold">
          Title
          <input
            autoFocus
            required
            name="title"
            maxLength={120}
            defaultValue={entry?.title}
            placeholder="Enter a content title"
            className={field}
          />
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Category
          <select name="category" defaultValue={entry?.category ?? category} className={field}>
            {categories.map((c) => (
              <option key={c.label}>{c.label}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Publication status
          <select name="status" defaultValue={entry?.status ?? 'Draft'} className={field}>
            {statuses.map((s) => (
              <option key={s.label}>{s.label}</option>
            ))}
          </select>
        </label>
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {entry &&
            (confirmDelete ? (
              <button
                type="button"
                onClick={() => remove(entry.id)}
                className="mr-auto inline-flex min-h-11 items-center justify-center rounded-[9px] bg-[#b4233c] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#931b30]"
              >
                Confirm Delete
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="mr-auto inline-flex min-h-11 items-center justify-center rounded-[9px] border border-[#f2d0d7] bg-white px-4 text-sm font-semibold text-[#b4233c] transition-colors hover:bg-[#fde9ec]"
              >
                Delete
              </button>
            ))}
          <button type="button" onClick={close} className={secondary}>
            Cancel
          </button>
          <button type="submit" className={primary}>
            {entry ? 'Save Changes' : 'Add Content'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

