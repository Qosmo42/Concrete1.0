import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Button, Card, Chip, Modal, Pill, SectionTitle } from '../components/ui'
import { cachedBookIds, invalidateEdits, loadShard } from '../lib/data'
import { exportAll, importAll, resetProgress, storageEstimate } from '../lib/db'
import { href } from '../lib/router'
import { useApp } from '../lib/store'
import type { ExamLevel } from '../lib/types'

export function More() {
  const { settings, setSettings, catalog, refresh, bump } = useApp()
  const [cached, setCached] = useState<string[]>([])
  const [dl, setDl] = useState<{ done: number; total: number } | null>(null)
  const [est, setEst] = useState<{ used: number; quota: number } | null>(null)
  const [msg, setMsg] = useState('')
  const [qr, setQr] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [scan, setScan] = useState(false)

  const reload = async () => {
    setCached(await cachedBookIds())
    setEst(await storageEstimate())
  }
  useEffect(() => {
    reload()
  }, [])

  const books = catalog?.books || []
  const downloadAll = async () => {
    setDl({ done: 0, total: books.length })
    let n = 0
    for (const b of books) {
      try {
        await loadShard(b.id)
      } catch {
        /* keep going */
      }
      setDl({ done: ++n, total: books.length })
    }
    setDl(null)
    reload()
  }

  const backup = async () => {
    const data = await exportAll()
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
    const name = `tnpsc-master-backup-${new Date().toISOString().slice(0, 10)}.json`
    const file = new File([blob], name, { type: 'application/json' })
    if ((navigator as any).canShare?.({ files: [file] })) {
      try {
        await (navigator as any).share({ files: [file], title: 'TNPSC Master backup' })
        return
      } catch {
        /* fall back to download */
      }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setMsg('Backup saved to your Downloads.')
  }

  const restore = async (f: File, mode: 'merge' | 'replace') => {
    try {
      const data = JSON.parse(await f.text())
      await importAll(data, mode)
      invalidateEdits()
      await refresh()
      bump()
      setMsg('Backup restored.')
    } catch (e) {
      setMsg(`Restore failed: ${(e as Error).message}`)
    }
  }

  const showQr = async () => {
    setQr(await QRCode.toDataURL(window.location.href.split('#')[0], { width: 320, margin: 1, color: { dark: '#2e1065' } }))
  }

  const toggleLevel = (l: ExamLevel) => {
    const has = settings.levels.includes(l)
    const next = has ? settings.levels.filter((x) => x !== l) : [...settings.levels, l]
    if (next.length) setSettings({ levels: next })
  }

  return (
    <div className="animate-in">
      <h1 className="text-2xl font-extrabold tracking-tight">Settings & Backup</h1>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:hidden">
        <a href={href('tables')} className="rounded-2xl bg-white p-4 text-sm font-semibold shadow-card dark:bg-slate-900">📊 Table Hub</a>
        <a href={href('studio')} className="rounded-2xl bg-white p-4 text-sm font-semibold shadow-card dark:bg-slate-900">📥 Import Studio</a>
        <a href={href('revise')} className="rounded-2xl bg-white p-4 text-sm font-semibold shadow-card dark:bg-slate-900">🔁 Revise</a>
      </div>

      <SectionTitle>Look & feel</SectionTitle>
      <Card className="space-y-4 p-5">
        <div>
          <p className="text-sm font-semibold">Theme</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {([['system', '🌓', 'Auto'], ['light', '☀️', 'Light'], ['dark', '🌙', 'Dark']] as const).map(([v, ic, l]) => (
              <button key={v} onClick={() => setSettings({ theme: v })} className={`btn3d flat-edge rounded-2xl p-3 text-center text-sm font-semibold ${(settings.theme || 'system') === v ? 'bg-brand-700 text-white' : 'bg-white dark:bg-slate-800'}`}>
                <span className="block text-2xl">{ic}</span>{l}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">Auto follows your phone or laptop setting.</p>
        </div>
        <div>
          <p className="text-sm font-semibold">Your name (for the greeting)</p>
          <input value={settings.name || ''} onChange={(e) => setSettings({ name: e.target.value.slice(0, 30) })} placeholder="Your name" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
        </div>
        <div>
          <p className="text-sm font-semibold">Lesson style</p>
          <div className="mt-2 flex gap-2">
            <Chip active={settings.simple !== false} onClick={() => setSettings({ simple: true })}>Simple explanation first</Chip>
            <Chip active={settings.simple === false} onClick={() => setSettings({ simple: false })}>Book text first</Chip>
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold">Daily goal</p>
          <div className="mt-2 flex gap-2">
            {[15, 30, 50, 80].map((n) => <Chip key={n} active={(settings.dailyGoal || 30) === n} onClick={() => setSettings({ dailyGoal: n })}>{n} cards/questions</Chip>)}
          </div>
        </div>
      </Card>

      <SectionTitle>Exam & language</SectionTitle>
      <Card className="space-y-4 p-5">
        <div>
          <p className="text-sm font-semibold">Exam level</p>
          <p className="text-xs text-slate-500">Group 4 & 2 use Class 6–10 depth; Group 1 & 2 add Class 11–12.</p>
          <div className="mt-2 flex gap-2">
            {(['G1', 'G2', 'G4'] as ExamLevel[]).map((l) => (
              <Chip key={l} active={settings.levels.includes(l)} onClick={() => toggleLevel(l)}>Group {l.slice(1)}</Chip>
            ))}
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold">Language paper (100 questions)</p>
          <div className="mt-2 flex gap-2">
            <Chip active={settings.langPaper === 'GT'} onClick={() => setSettings({ langPaper: 'GT' })}>General Tamil · பொதுத் தமிழ்</Chip>
            <Chip active={settings.langPaper === 'GE'} onClick={() => setSettings({ langPaper: 'GE' })}>General English</Chip>
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold">Interface language</p>
          <p className="text-xs text-slate-500">Changes menus, unit names and glossary display. Lesson text stays as printed in the book (Tamil or English).</p>
          <div className="mt-2 flex gap-2">
            <Chip active={settings.uiLang === 'en'} onClick={() => setSettings({ uiLang: 'en' })}>English</Chip>
            <Chip active={settings.uiLang === 'ta'} onClick={() => setSettings({ uiLang: 'ta' })}>தமிழ்</Chip>
            <Chip active={settings.uiLang === 'both'} onClick={() => setSettings({ uiLang: 'both' })}>Side by side</Chip>
          </div>
        </div>
      </Card>

      <SectionTitle>Offline</SectionTitle>
      <Card className="p-5">
        <p className="text-sm">{cached.length} of {books.length} books saved on this device{est ? ` · ${(est.used / 1e6).toFixed(0)} MB used` : ''}.</p>
        <p className="text-xs text-slate-500">Books download automatically when you open them. Download all once to study anywhere without internet (about 20 MB).</p>
        <Button className="mt-3" disabled={!!dl} onClick={downloadAll}>{dl ? `Downloading ${dl.done}/${dl.total}…` : 'Download all books'}</Button>
      </Card>

      <SectionTitle>Move between laptop and phone</SectionTitle>
      <Card className="space-y-3 p-5">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Your progress, imports, edits and revision deck live in this browser. To move them: <b>Back up</b> here → send the file to the other device (WhatsApp to yourself, Drive, Bluetooth, USB) → open TNPSC Master there → <b>Restore</b>.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={backup}>⬇ Back up now</Button>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-800 dark:bg-brand-950 dark:text-brand-200">
            ⬆ Restore (merge)
            <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0], 'merge')} />
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ring-1 ring-slate-300 dark:ring-slate-600">
            Restore (replace)
            <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0], 'replace')} />
          </label>
          <Button variant="soft" onClick={showQr}>▦ QR to open app on phone</Button>
          {'BarcodeDetector' in window && <Button variant="ghost" onClick={() => setScan(true)}>📷 Scan a QR</Button>}
        </div>
        {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
      </Card>

      <SectionTitle>Reset</SectionTitle>
      <Card className="p-5">
        <p className="text-sm text-slate-500">Clears study progress, answers and the revision deck. Your imported notes and card fixes are kept.</p>
        <Button className="mt-3" variant="danger" onClick={() => setConfirm(true)}>Reset progress…</Button>
      </Card>

      <SectionTitle>About</SectionTitle>
      <Card className="p-5 text-sm text-slate-600 dark:text-slate-300">
        <p>
          <b>TNPSC Master</b> is built from {catalog?.chapters.length} lessons in {books.length} Tamil Nadu Samacheer Kalvi textbooks (Classes 6–12). Everything runs in your browser: no account, no server, no paid service, no usage limits.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><Pill tone="emerald">Textbook key</Pill> answers printed in the book (Class 11–12 History).</li>
          <li><Pill tone="sky">From lesson text</Pill> questions made from a sentence in the lesson, so the answer is that sentence.</li>
          <li><Pill tone="amber">Likely answer</Pill> the option the lesson text supports — confirm it once and it is saved.</li>
          <li><Pill tone="rose">No key</Pill> the book prints no answer; tap the right option to save your own.</li>
        </ul>
        <p className="mt-2">Text was extracted automatically, so some Tamil letters or scanned (Geography 11–12) lines may be imperfect — use ✎ Edit on any card to fix it.</p>
      </Card>

      <Modal open={!!qr} onClose={() => setQr(null)} title="Open TNPSC Master on your phone">
        {qr && <img src={qr} alt="QR code with the app link" className="mx-auto w-64 rounded-xl" />}
        <p className="mt-3 text-center text-sm text-slate-500">Scan with the phone camera, then use “Add to Home Screen”. To bring your progress along, use Back up / Restore.</p>
      </Modal>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Reset progress?">
        <p className="text-sm text-slate-600 dark:text-slate-300">This deletes lesson progress, quiz answers, bookmarks and the revision deck on this device. Make a backup first if you might want them back.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="danger" onClick={async () => { await resetProgress({ progress: true, answers: true, srs: true, bookmarks: true }); setConfirm(false); bump(); setMsg('Progress reset.') }}>Yes, reset</Button>
          <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
        </div>
      </Modal>
      {scan && <Scanner onClose={() => setScan(false)} />}
    </div>
  )
}

function Scanner({ onClose }: { onClose: () => void }) {
  const [err, setErr] = useState('')
  useEffect(() => {
    let stream: MediaStream | null = null
    let stop = false
    const video = document.getElementById('qrv') as HTMLVideoElement
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        video.srcObject = stream
        await video.play()
        const det = new (window as any).BarcodeDetector({ formats: ['qr_code'] })
        while (!stop) {
          const codes = await det.detect(video)
          if (codes[0]?.rawValue) {
            const v = codes[0].rawValue as string
            if (/^https?:\/\//.test(v)) window.location.href = v
            break
          }
          await new Promise((r) => setTimeout(r, 300))
        }
      } catch (e) {
        setErr((e as Error).message)
      }
    })()
    return () => {
      stop = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])
  return (
    <Modal open onClose={onClose} title="Scan QR">
      <video id="qrv" className="w-full rounded-xl bg-black" muted playsInline />
      {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
    </Modal>
  )
}
