import { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  BUSINESS_TYPES,
  PLATFORMS,
  type BusinessType,
  type ContentDraft,
  type Platform,
  type ScheduleItem,
} from '../types/studio';

interface CalendarPageProps {
  schedules: ScheduleItem[];
  drafts: ContentDraft[];
  onSaveSchedule: (
    item: Omit<ScheduleItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => void;
  onDeleteSchedule: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const SCHEDULE_STATUSES: ScheduleItem['status'][] = [
  'Direncanakan',
  'Menunggu Persetujuan',
  'Terbit (Manual)',
  'Ditunda',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function CalendarPage({
  schedules,
  drafts,
  onSaveSchedule,
  onDeleteSchedule,
  onNotify,
}: CalendarPageProps) {
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const today = new Date();
  const [cursorYear, setCursorYear] = useState(today.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(today.getMonth());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [formDraftId, setFormDraftId] = useState<string>('');
  const [formTitle, setFormTitle] = useState('');
  const [formBusiness, setFormBusiness] = useState<BusinessType>('Affiliate Marketing');
  const [formPlatform, setFormPlatform] = useState<Platform>('TikTok');
  const [formDate, setFormDate] = useState(today.toISOString().slice(0, 10));
  const [formTime, setFormTime] = useState('19:00');
  const [formStatus, setFormStatus] = useState<ScheduleItem['status']>('Direncanakan');
  const [formNotes, setFormNotes] = useState('');

  const calendarCells = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth, 1).getDay();
    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateStr: `${cursorYear}-${pad2(cursorMonth + 1)}-${pad2(d)}`,
        dayNum: d,
      });
    }
    return cells;
  }, [cursorYear, cursorMonth]);

  function openNewModal(defaultDate?: string) {
    setEditingId(null);
    setFormDraftId('');
    setFormTitle('');
    setFormBusiness('Affiliate Marketing');
    setFormPlatform('TikTok');
    setFormDate(defaultDate || new Date().toISOString().slice(0, 10));
    setFormTime('19:00');
    setFormStatus('Direncanakan');
    setFormNotes('');
    setModalOpen(true);
  }

  function openEditModal(item: ScheduleItem) {
    setEditingId(item.id);
    setFormDraftId(item.draftId || '');
    setFormTitle(item.title);
    setFormBusiness(item.businessType);
    setFormPlatform(item.platform);
    setFormDate(item.scheduledDate);
    setFormTime(item.scheduledTime);
    setFormStatus(item.status);
    setFormNotes(item.notes);
    setModalOpen(true);
  }

  function handleSelectDraft(draftId: string) {
    setFormDraftId(draftId);
    const found = drafts.find((d) => d.id === draftId);
    if (found) {
      setFormTitle(found.title);
      setFormBusiness(found.businessType);
      setFormPlatform(found.platform);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formTitle.trim()) return;
    onSaveSchedule({
      id: editingId || undefined,
      draftId: formDraftId || null,
      title: formTitle.trim(),
      businessType: formBusiness,
      platform: formPlatform,
      scheduledDate: formDate,
      scheduledTime: formTime,
      status: formStatus,
      notes: formNotes.trim(),
    });
    setModalOpen(false);
    onNotify(
      'success',
      editingId ? 'Jadwal berhasil diperbarui.' : 'Jadwal baru ditambahkan ke kalender.'
    );
  }

  function prevMonth() {
    if (cursorMonth === 0) {
      setCursorMonth(11);
      setCursorYear((y) => y - 1);
    } else {
      setCursorMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (cursorMonth === 11) {
      setCursorMonth(0);
      setCursorYear((y) => y + 1);
    } else {
      setCursorMonth((m) => m + 1);
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
            Kalender Konten
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Atur rencana jadwal upload secara manual untuk TikTok, Instagram, YouTube, dan Facebook.
            Aplikasi ini tidak mempublikasikan konten secara otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                viewMode === 'calendar'
                  ? 'bg-white text-[#0B162C] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B162C]'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Kalender
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-white text-[#0B162C] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B162C]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Daftar
            </button>
          </div>

          <button
            type="button"
            onClick={() => openNewModal()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Jadwal
          </button>
        </div>
      </header>

      {viewMode === 'calendar' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="font-display text-base font-semibold text-[#0B162C]">
              {MONTH_NAMES[cursorMonth]} {cursorYear}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={prevMonth}
                className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50"
                aria-label="Bulan sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCursorYear(now.getFullYear());
                  setCursorMonth(now.getMonth());
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={nextMonth}
                className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50"
                aria-label="Bulan berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[680px]">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-medium text-slate-600">
                {DAY_NAMES.map((day) => (
                  <div key={day} className="py-2">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
                {calendarCells.map((cell, idx) => {
                  const items = cell.dateStr
                    ? schedules.filter((s) => s.scheduledDate === cell.dateStr)
                    : [];
                  const isToday = cell.dateStr === todayStr;
                  return (
                    <div
                      key={idx}
                      className={`min-h-[108px] p-2 ${cell.dateStr ? 'bg-white' : 'bg-slate-50/70'}`}
                    >
                      {cell.dateStr && (
                        <>
                          <div className="mb-1.5 flex items-center justify-between">
                            <span
                              className={`font-mono text-xs tabular-nums ${
                                isToday
                                  ? 'rounded bg-blue-600 px-1.5 py-0.5 font-semibold text-white'
                                  : 'font-medium text-slate-600'
                              }`}
                            >
                              {cell.dayNum}
                            </span>
                            <button
                              type="button"
                              onClick={() => openNewModal(cell.dateStr!)}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-blue-700"
                              aria-label={`Tambah jadwal pada ${cell.dateStr}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="space-y-1">
                            {items.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="block w-full truncate rounded border border-blue-200 bg-blue-50 px-1.5 py-1 text-left text-[11px] font-medium text-[#0B162C] hover:bg-blue-100"
                                title={`${item.scheduledTime} · ${item.platform} · ${item.title}`}
                              >
                                <span className="font-mono text-blue-700">
                                  {item.scheduledTime}
                                </span>{' '}
                                {item.title}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {schedules.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-800">Belum ada jadwal konten</p>
              <p className="mt-1 text-xs text-slate-500">
                Tambahkan rencana tanggal dan jam upload manual untuk mulai menyusun ritme
                produksi.
              </p>
              <button
                type="button"
                onClick={() => openNewModal()}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Buat Jadwal Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Tanggal & Jam</th>
                    <th className="px-4 py-3">Judul Rencana</th>
                    <th className="px-4 py-3">Bisnis</th>
                    <th className="px-4 py-3">Platform</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schedules.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-xs tabular-nums text-slate-700">
                        {item.scheduledDate} · {item.scheduledTime}
                      </td>
                      <td className="max-w-[260px] truncate px-4 py-3 font-medium text-slate-900">
                        {item.title}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {item.businessType}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {item.platform}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">{item.status}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteSchedule(item.id);
                                setConfirmDeleteId(null);
                                onNotify('info', 'Jadwal dihapus.');
                              }}
                              className="text-xs font-medium text-red-700 hover:underline"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-xs text-slate-500 hover:underline"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                              aria-label="Edit jadwal"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              aria-label="Hapus jadwal"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#0B162C]">
                {editingId ? 'Edit Jadwal Konten' : 'Tambah Jadwal Konten'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {drafts.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Tautkan ke Draft (Opsional)
                  </label>
                  <select
                    value={formDraftId}
                    onChange={(e) => handleSelectDraft(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">-- Tidak ditautkan --</option>
                    {drafts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Judul Rencana *
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Bisnis</label>
                  <select
                    value={formBusiness}
                    onChange={(e) => setFormBusiness(e.target.value as BusinessType)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {BUSINESS_TYPES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Platform</label>
                  <select
                    value={formPlatform}
                    onChange={(e) => setFormPlatform(e.target.value as Platform)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Jam</label>
                  <input
                    type="time"
                    required
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Status Rencana
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as ScheduleItem['status'])}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {SCHEDULE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Catatan</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Checklist sebelum upload manual..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                {editingId ? (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteSchedule(editingId);
                      setModalOpen(false);
                      onNotify('info', 'Jadwal dihapus dari kalender.');
                    }}
                    className="text-xs font-medium text-red-700 hover:underline"
                  >
                    Hapus Jadwal Ini
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    Simpan Jadwal
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
