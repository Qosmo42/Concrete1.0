import { useState } from 'react';
import { FilePenLine, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { ClientRecord } from '../types/studio';

interface ClientsPageProps {
  clients: ClientRecord[];
  onSaveClient: (
    client: Omit<ClientRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<void> | void;
  onDeleteClient: (id: string) => Promise<void> | void;
  onSendBriefToScript: (client: ClientRecord) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const CLIENT_STATUSES: ClientRecord['status'][] = [
  'Diskusi',
  'Brief Disetujui',
  'Produksi',
  'Revisi',
  'Selesai',
];

export function ClientsPage({
  clients,
  onSaveClient,
  onDeleteClient,
  onSendBriefToScript,
  onNotify,
}: ClientsPageProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [niche, setNiche] = useState('');
  const [brief, setBrief] = useState('');
  const [budgetNote, setBudgetNote] = useState('');
  const [status, setStatus] = useState<ClientRecord['status']>('Diskusi');
  const [notes, setNotes] = useState('');

  function openNew() {
    setEditingId(null);
    setName('');
    setBusinessName('');
    setContactInfo('');
    setNiche('');
    setBrief('');
    setBudgetNote('');
    setStatus('Diskusi');
    setNotes('');
    setModalOpen(true);
  }

  function openEdit(c: ClientRecord) {
    setEditingId(c.id);
    setName(c.name);
    setBusinessName(c.businessName);
    setContactInfo(c.contactInfo);
    setNiche(c.niche);
    setBrief(c.brief);
    setBudgetNote(c.budgetNote);
    setStatus(c.status);
    setNotes(c.notes);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await onSaveClient({
      id: editingId || undefined,
      name: name.trim(),
      businessName: businessName.trim(),
      contactInfo: contactInfo.trim(),
      niche: niche.trim(),
      brief: brief.trim(),
      budgetNote: budgetNote.trim(),
      status,
      notes: notes.trim(),
    });
    setModalOpen(false);
    onNotify('success', editingId ? 'Data klien diperbarui.' : 'Klien UMKM baru ditambahkan.');
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
            Klien & Brief UMKM
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola data klien dan brief iklan untuk mesin bisnis Jasa Video AI (tabel{' '}
            <span className="font-mono text-xs">clients</span> di Cloudflare D1).
          </p>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Tambah Klien
        </button>
      </header>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {clients.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">Belum ada data klien UMKM</p>
            <p className="mt-1 text-xs text-slate-500">
              Catat nama usaha, kontak, brief produk, dan status pengerjaan agar mudah diteruskan ke
              Script Writer.
            </p>
            <button
              type="button"
              onClick={openNew}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Catat Klien Pertama
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Klien & Usaha</th>
                  <th className="px-4 py-3">Niche</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Catatan Anggaran</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clients.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="max-w-[260px] px-5 py-3">
                      <p className="truncate font-medium text-slate-900">
                        {c.name}
                        {c.businessName ? ` · ${c.businessName}` : ''}
                      </p>
                      <p className="truncate text-xs text-slate-500">{c.contactInfo || '—'}</p>
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-3 text-slate-600">
                      {c.niche || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">{c.status}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {c.budgetNote || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {confirmDeleteId === c.id ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteClient(c.id);
                              setConfirmDeleteId(null);
                              onNotify('info', 'Data klien dihapus.');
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
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSendBriefToScript(c)}
                            className="rounded p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700"
                            title="Buka Script Writer dari brief ini"
                            aria-label="Buat script dari brief"
                          >
                            <FilePenLine className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                            aria-label="Edit klien"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(c.id)}
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                            aria-label="Hapus klien"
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#0B162C]">
                {editingId ? 'Edit Klien UMKM' : 'Tambah Klien UMKM'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
                aria-label="Tutup dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nama PIC / Klien *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nama Usaha
                  </label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Kontak</label>
                  <input
                    type="text"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="WhatsApp / Email"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ClientRecord['status'])}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {CLIENT_STATUSES.map((s) => (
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
                    value={niche}
                    onChange={(e) => setNiche(e.target.value)}
                    placeholder="F&B, Skincare, Fashion..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Catatan Anggaran
                  </label>
                  <input
                    type="text"
                    value={budgetNote}
                    onChange={(e) => setBudgetNote(e.target.value)}
                    placeholder="Opsional"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Brief Klien</label>
                <textarea
                  rows={4}
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                  placeholder="Produk utama, target audiens, pesan kunci, durasi yang diinginkan..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Catatan Internal
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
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
                  Simpan Klien
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
