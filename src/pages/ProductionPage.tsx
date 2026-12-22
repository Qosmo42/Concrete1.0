import { useMemo, useState } from 'react';
import { Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  BUSINESS_TYPES,
  PLATFORMS,
  PRODUCTION_STATUSES,
  type BusinessType,
  type ContentDraft,
  type Platform,
  type ProductionStatus,
} from '../types/studio';

interface ProductionPageProps {
  drafts: ContentDraft[];
  onSaveDraft: (
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => void;
  onDeleteDraft: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ProductionPage({
  drafts,
  onSaveDraft,
  onDeleteDraft,
  onNotify,
}: ProductionPageProps) {
  const [search, setSearch] = useState('');
  const [filterBusiness, setFilterBusiness] = useState<string>('ALL');
  const [filterPlatform, setFilterPlatform] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editing, setEditing] = useState<
    (Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }) | null
  >(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drafts.filter((d) => {
      if (filterBusiness !== 'ALL' && d.businessType !== filterBusiness) return false;
      if (filterPlatform !== 'ALL' && d.platform !== filterPlatform) return false;
      if (filterStatus !== 'ALL' && d.status !== filterStatus) return false;
      if (
        q &&
        !d.title.toLowerCase().includes(q) &&
        !d.niche.toLowerCase().includes(q) &&
        !d.script.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [drafts, search, filterBusiness, filterPlatform, filterStatus]);

  function openNewDraft() {
    setEditing({
      title: '',
      businessType: 'Affiliate Marketing',
      platform: 'TikTok',
      status: 'Ide',
      niche: '',
      language: 'Bahasa Indonesia',
      targetAudience: '',
      duration: '30-45 detik',
      contentStyle: 'Visual estetis tanpa wajah + teks layar & voice over',
      contentGoal: 'Konversi / klik tautan',
      hook: '',
      script: '',
      cta: '',
      storyboard: [],
      platformAdaptations: [],
      imagePrompts: '',
      videoPrompts: '',
      audioPrompts: '',
      seoMetadata: {
        titles: [],
        description: '',
        hashtags: [],
        keywords: [],
        thumbnailConcept: '',
      },
      researchNotes: '',
      notes: '',
      ownerApproved: false,
    });
  }

  function handleStatusQuickChange(draft: ContentDraft, nextStatus: ProductionStatus) {
    if (nextStatus === 'Terbit' && !draft.ownerApproved) {
      setEditing({ ...draft, status: nextStatus });
      onNotify(
        'info',
        'Centang persetujuan pemilik terlebih dahulu sebelum menandai draft sebagai Terbit.'
      );
      return;
    }
    onSaveDraft({ ...draft, status: nextStatus });
    onNotify('success', `Status "${draft.title}" diperbarui menjadi ${nextStatus}.`);
  }

  function handleDuplicate(draft: ContentDraft) {
    const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = draft;
    onSaveDraft({
      ...rest,
      title: `${draft.title} (Salinan)`,
      status: 'Ide',
      ownerApproved: false,
    });
    onNotify('success', 'Salinan draft dibuat.');
  }

  function handleSaveEditing(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editing.title.trim()) return;
    if (editing.status === 'Terbit' && !editing.ownerApproved) {
      onNotify(
        'error',
        'Tidak boleh menandai Terbit tanpa mencentang persetujuan pemilik.'
      );
      return;
    }
    onSaveDraft({ ...editing, title: editing.title.trim() });
    setEditing(null);
    onNotify('success', editing.id ? 'Draft berhasil diperbarui.' : 'Draft baru dibuat.');
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
            Manajemen Produksi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola seluruh draft dari tahap Ide hingga Terbit (manual setelah persetujuan Anda).
          </p>
        </div>
        <button
          type="button"
          onClick={openNewDraft}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Draft Baru
        </button>
      </header>

      {/* Filter bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul, niche, atau isi..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <select
          value={filterBusiness}
          onChange={(e) => setFilterBusiness(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          <option value="ALL">Semua Mesin Bisnis</option>
          {BUSINESS_TYPES.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <select
          value={filterPlatform}
          onChange={(e) => setFilterPlatform(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          <option value="ALL">Semua Platform</option>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        >
          <option value="ALL">Semua Status</option>
          {PRODUCTION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              {drafts.length === 0
                ? 'Belum ada draft produksi tersimpan'
                : 'Tidak ada draft yang cocok dengan filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Simpan hasil dari Generator Ide, Script Writer, atau Studio Prompt, atau buat draft
              manual baru.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Judul Konten</th>
                  <th className="px-4 py-3">Mesin Bisnis</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Status Produksi</th>
                  <th className="px-4 py-3">Persetujuan</th>
                  <th className="px-4 py-3 text-right">Diperbarui</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((draft) => (
                  <tr key={draft.id} className="hover:bg-slate-50/70">
                    <td className="max-w-[260px] px-5 py-3">
                      <p className="truncate font-medium text-slate-900">{draft.title}</p>
                      <p className="truncate text-xs text-slate-500">
                        {draft.niche || 'Tanpa niche'}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {draft.businessType}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {draft.platform}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          handleStatusQuickChange(draft, e.target.value as ProductionStatus)
                        }
                        aria-label={`Ubah status ${draft.title}`}
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                      >
                        {PRODUCTION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {draft.ownerApproved ? 'Disetujui' : 'Belum'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                      {new Date(draft.updatedAt).toLocaleDateString('id-ID')}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {confirmDeleteId === draft.id ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteDraft(draft.id);
                              setConfirmDeleteId(null);
                              onNotify('info', 'Draft dihapus.');
                            }}
                            className="text-xs font-medium text-red-700 hover:underline"
                          >
                            Ya, Hapus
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
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditing({ ...draft })}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                            aria-label="Edit draft"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(draft)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            aria-label="Duplikasi draft"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(draft.id)}
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                            aria-label="Hapus draft"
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

      {/* Edit Draft Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-lg font-semibold text-[#0B162C]">
                {editing.id ? 'Edit Draft Produksi' : 'Draft Produksi Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup editor"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditing} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Judul Konten *
                </label>
                <input
                  type="text"
                  required
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Mesin Bisnis
                  </label>
                  <select
                    value={editing.businessType}
                    onChange={(e) =>
                      setEditing({ ...editing, businessType: e.target.value as BusinessType })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
                    value={editing.platform}
                    onChange={(e) =>
                      setEditing({ ...editing, platform: e.target.value as Platform })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
                  <select
                    value={editing.status}
                    onChange={(e) =>
                      setEditing({ ...editing, status: e.target.value as ProductionStatus })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {PRODUCTION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Niche</label>
                  <input
                    type="text"
                    value={editing.niche}
                    onChange={(e) => setEditing({ ...editing, niche: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Durasi</label>
                  <input
                    type="text"
                    value={editing.duration}
                    onChange={(e) => setEditing({ ...editing, duration: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Hook 3 Detik Pertama
                </label>
                <textarea
                  rows={2}
                  value={editing.hook}
                  onChange={(e) => setEditing({ ...editing, hook: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Naskah</label>
                <textarea
                  rows={5}
                  value={editing.script}
                  onChange={(e) => setEditing({ ...editing, script: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">CTA</label>
                <input
                  type="text"
                  value={editing.cta}
                  onChange={(e) => setEditing({ ...editing, cta: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Prompt Gambar
                  </label>
                  <textarea
                    rows={3}
                    value={editing.imagePrompts}
                    onChange={(e) => setEditing({ ...editing, imagePrompts: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Prompt Video
                  </label>
                  <textarea
                    rows={3}
                    value={editing.videoPrompts}
                    onChange={(e) => setEditing({ ...editing, videoPrompts: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Prompt Audio / ASMR
                  </label>
                  <textarea
                    rows={3}
                    value={editing.audioPrompts}
                    onChange={(e) => setEditing({ ...editing, audioPrompts: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Catatan Riset / Internal
                </label>
                <textarea
                  rows={2}
                  value={editing.notes}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={editing.ownerApproved}
                  onChange={(e) => setEditing({ ...editing, ownerApproved: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <strong className="text-slate-900">Persetujuan Pemilik:</strong> Saya telah
                  memeriksa naskah, keaslian, dan kesesuaian konten ini secara manual (wajib
                  dicentang sebelum status Terbit).
                </span>
              </label>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
