import type { Dict } from './i18n'
import type { Cell, Table } from './reportData'
import { fmtDur, calc, parseDate } from './time'
import type { Item, Prep, TimeEntry } from './types'
import fontUrl from '../assets/DejaVuSans.ttf?url'

// Heavy libraries are imported on demand so the app starts fast.
async function newPdf(landscape: boolean) {
  const [{ jsPDF }, autoTable] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' })
  // Unicode font: standard PDF fonts cannot print ă ș ț
  const buf = await (await fetch(fontUrl)).arrayBuffer()
  let bin = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000))
  doc.addFileToVFS('DejaVuSans.ttf', btoa(bin)); doc.addFont('DejaVuSans.ttf', 'DejaVu', 'normal'); doc.setFont('DejaVu')
  return { doc, table: autoTable.default }
}
type Pdf = Awaited<ReturnType<typeof newPdf>>
const head = (p: Pdf, title: string, sub: string, t: Dict) => {
  p.doc.setFontSize(16); p.doc.text(`${t.appName} – ${title}`, 14, 16)
  p.doc.setFontSize(9); p.doc.text(`${sub}  ·  ${t.generatedOn} ${new Date().toLocaleString(t.locale)}`, 14, 22)
  return 28
}
const lastY = (p: Pdf) => (p.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
function addTable(p: Pdf, tb: Table, y: number, fs = 10) {
  const small = tb.head.length <= 4 // few columns: size to content instead of stretching across the page
  p.table(p.doc, { startY: y, head: [tb.head], body: tb.rows.map(r => r.map(String)), foot: tb.foot ? [tb.foot.map(String)] : undefined, theme: 'grid',
    tableWidth: small ? 'wrap' : 'auto', showFoot: 'lastPage',
    styles: { font: 'DejaVu', fontSize: fs, cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.2, textColor: [15, 23, 42], valign: 'middle' },
    headStyles: { fillColor: [15, 23, 42], textColor: [245, 184, 0], font: 'DejaVu', fontStyle: 'normal', halign: 'center', valign: 'middle' },
    footStyles: { fillColor: [254, 243, 199], textColor: [15, 23, 42], font: 'DejaVu', fontStyle: 'normal' },
    alternateRowStyles: { fillColor: [241, 245, 249] }, margin: { left: 14, right: 14, bottom: 14 } })
  return lastY(p) + 8
}
function pageNumbers(p: Pdf, t: Dict) {
  const n = p.doc.getNumberOfPages(); const w = p.doc.internal.pageSize.getWidth(); const h = p.doc.internal.pageSize.getHeight()
  for (let i = 1; i <= n; i++) { p.doc.setPage(i); p.doc.setFontSize(8); p.doc.setTextColor(100); p.doc.text(`${t.appName}  ·  ${i} / ${n}`, w - 14, h - 7, { align: 'right' }); p.doc.setTextColor(0) }
}
export async function tablesToPdf(title: string, sub: string, tables: { title?: string; table: Table }[], t: Dict, landscape = true): Promise<Blob> {
  const p = await newPdf(landscape); let y = head(p, title, sub, t)
  const limit = p.doc.internal.pageSize.getHeight() - 35
  for (const x of tables) {
    if (x.title) { if (y > limit) { p.doc.addPage(); y = 16 } p.doc.setFontSize(12); p.doc.text(x.title, 14, y); y += 3 }
    y = addTable(p, x.table, y)
    if (y > limit) { p.doc.addPage(); y = 16 }
  }
  pageNumbers(p, t)
  return p.doc.output('blob')
}

const isTime = (v: Cell) => typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v)
const isDur = (v: Cell) => typeof v === 'string' && /^\d+h\d{2}$/.test(v)
export async function tablesToXlsx(sheets: { name: string; table: Table }[]): Promise<Blob> {
  const { default: write } = await import('write-excel-file/universal-single-thread')
  const line = { borderColor: '#CBD5E1', borderStyle: 'thin' as const }
  const head = { fontWeight: 'bold' as const, textColor: '#F5B800', backgroundColor: '#0F172A', align: 'center' as const, alignVertical: 'center' as const, wrap: true, ...line }
  const cell = (v: Cell, foot: boolean, zebra: boolean) => {
    const st = { ...line, alignVertical: 'center' as const, ...(foot ? { fontWeight: 'bold' as const, backgroundColor: '#FEF3C7' } : zebra ? { backgroundColor: '#F1F5F9' } : {}),
      ...(typeof v === 'number' || isTime(v) || isDur(v) ? { align: 'center' as const } : { align: 'left' as const, wrap: true }) }
    if (typeof v === 'number') return { type: Number, value: v, ...(Number.isInteger(v) ? {} : { format: '0.00' }), ...st }
    return { type: String, value: String(v), ...st }
  }
  const data = sheets.map(s => {
    const all = [s.table.head, ...s.table.rows, ...(s.table.foot ? [s.table.foot] : [])]
    // column width = longest content (+ padding), so nothing is cut off or shown as ####
    const columns = s.table.head.map((_h, c) => ({ width: Math.min(40, Math.max(11, ...all.map((r, i) => (i === 0 ? Math.ceil(String(r[c]).length / 2) : String(r[c] ?? '').length)) .map(n => n + 3))) }))
    return {
      sheet: s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '), columns,
      data: [s.table.head.map(h => ({ type: String, value: h, ...head, height: 34 })),
        ...s.table.rows.map((r, i) => r.map(v => cell(v, false, i % 2 === 1))), ...(s.table.foot ? [s.table.foot.map(v => cell(v, true, false))] : [])],
      stickyRowsCount: 1, orientation: 'landscape' as const,
    }
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return await (write as any)(data).toBlob()
}

/** Simple daily work report (PDF): entries, totals, the day's materials/tools/documents, notes, signature. */
export async function dailyReportPdf(date: string, entries: TimeEntry[], items: Item[], prep: Prep | undefined, t: Dict): Promise<Blob> {
  const p = await newPdf(false)
  const day = parseDate(date).toLocaleDateString(t.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  let y = head(p, t.dailyReport, day, t)
  const total = entries.reduce((s, e) => s + calc(e).total, 0)
  for (const e of entries) {
    const c = calc(e)
    p.doc.setFontSize(11); p.doc.text(`${t.chantier}: ${e.chantier || '—'}`, 14, y); y += 2
    y = addTable(p, { head: [t.greenArrival, t.greenDeparture, t.chantierArrival, t.chantierDeparture, t.endOfDay, t.breakMin],
      rows: [[e.greenArrival ?? '–', e.greenDeparture ?? '–', e.chantierArrival ?? '–', e.chantierDeparture ?? '–', e.endOfDay ?? '–', e.breakMin]] }, y + 1, 9)
    y = addTable(p, { head: [t.depot, t.travel, t.atChantier, t.returnTravel, t.total], rows: [[fmtDur(c.depot), fmtDur(c.travel), fmtDur(c.chantier), fmtDur(c.returnTravel), fmtDur(c.total)]] }, y - 3, 9)
    if (e.notes) { p.doc.setFontSize(9); p.doc.text(`${t.notes}: ${e.notes}`, 14, y - 2, { maxWidth: 180 }); y += 8 }
  }
  p.doc.setFontSize(12); p.doc.text(`${t.total}: ${fmtDur(total)}`, 14, y); y += 8
  const kind = (k: string) => (k === 'material' ? t.materials : k === 'tool' ? t.tools : t.documents)
  if (items.length) {
    p.doc.setFontSize(11); p.doc.text(t.materialsOfDay, 14, y); y += 2
    y = addTable(p, { head: [t.colKind, t.itemName, t.colQty, t.colPrepared], rows: items.map(i => [kind(i.kind), i.name, i.qty ? t.qtyText(i.qty, i.unit!) : '', i.prepared ? t.yes : t.no]) }, y + 1, 9)
  }
  if (prep?.notes) { p.doc.setFontSize(9); p.doc.text(`${t.notes}: ${prep.notes}`, 14, y, { maxWidth: 180 }); y += 10 }
  p.doc.setFontSize(10); p.doc.line(14, Math.max(y + 20, 250), 90, Math.max(y + 20, 250)); p.doc.text(t.signature, 14, Math.max(y + 25, 255))
  pageNumbers(p, t)
  return p.doc.output('blob')
}
