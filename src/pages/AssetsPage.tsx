import { useState } from 'react';
import { ExternalLink, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { AssetRecord, ContentDraft } from '../types/studio';

interface AssetsPageProps {
  assets: AssetRecord[];
  drafts: ContentDraft[];
  onSaveAsset: (
    asset: Omit<AssetRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<void> | void;
  onDeleteAsset: (id: string) => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validateDriveUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') {
      return 'URL Google Drive harus menggunakan HTTPS.';
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host !== 'drive.google.com' &&
      host !== 'docs.google.com' &&
      !host.endsWith('.googleusercontent.com')
    ) {
      return 'Gunakan tautan resmi Google Drive (drive.google.com atau docs.google.com).';
    }
    return null;
  } catch {
    return 'Format URL tidak valid.';
  }
}

const FILE_TYPES = [
  'video/mp4',
  'image/png',
  'image/jpeg',
  'audio/wav',
  'audio/mpeg',
  'application/zip',
  'lainnya',
];

export function AssetsPage({
  assets,
  drafts,
  onSaveAsset,
  onDeleteAsset,
  onNotify,
}: AssetsPageProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState('video/mp4');
  const [fileSizeMb, setFileSizeMb] = useState('');
  const [googleDriveUrl, setGoogleDriveUrl] = useState('');
  const [projectId, setProjectId] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function openNew() {
    setEditingId(null);
    setFileName('');
    setFileType('video/mp4');
    setFileSizeMb('');
    setGoogleDriveUrl('');
    setProjectId('');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(item: AssetRecord) {
    setEditingId(item.id);
    setFileName(item.fileName);
    setFileType(item.fileType);
    setFileSizeMb(item.fileSizeBytes > 0 ? String((item.fileSizeBytes / (1024 * 1024)).toFixed(2)) : '');
    setGoogleDriveUrl(item.googleDriveUrl);
    setProjectId(item.projectId || '');
    setNotes(item.notes);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const urlError = validateDriveUrl(googleDriveUrl);
    if (urlError) {
      setFormError(urlError);
      return;
    }
    const mbVal = Number(fileSizeMb);
    const bytes = Number.isFinite(mbVal) && mbVal > 0 ? Math.round(mbVal * 1024 * 1024) : 0;

    try {
      await onSaveAsset({
        id: editingId || undefined,
        projectId: projectId || null,
        fileName: fileName.trim(),
        fileType,
        fileSizeBytes: bytes,
        googleDriveUrl: googleDriveUrl.trim(),
        notes: notes.trim(),
      });
      setModalOpen(false);
      onNotify(
        'success',
        editingId ? 'Metadata aset Google Drive diperbarui.' : 'Metadata aset disimpan ke daftar.'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan aset.');
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
            Aset Google Drive
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Catat nama file, tipe, ukuran, dan URL Google Drive untuk aset gambar, video, dan audio.
            Tidak ada file binary yang disimpan di Cloudflare D1 atau Cloudflare R2.
          </p>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Catat Aset Drive
        </button>
      </header>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {assets.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">Belum ada tautan aset dicatat</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              Unggah file gambar, video, atau audio Anda ke Google Drive terlebih dahulu, lalu simpan
              metadata dan tautannya di sini agar terhubung dengan proyek di D1.
            </p>
            <button
              type="button"
              onClick={openNew}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Tambah Aset Pertama
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Nama File</th>
                  <th className="px-4 py-3">Tipe</th>
                  <th className="px-4 py-3 text-right">Ukuran</th>
                  <th className="px-4 py-3">Proyek Terkait</th>
                  <th className="px-4 py-3">Tautan Google Drive</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assets.map((asset) => {
                  const linked = asset.projectId
                    ? drafts.find((d) => d.id === asset.projectId)?.title
                    : null;
                  const safeUrl = validateDriveUrl(asset.googleDriveUrl) === null;
                  return (
                    <tr key={asset.id} className="hover:bg-slate-50/70">
                      <td className="max-w-[220px] px-5 py-3">
                        <p className="truncate font-medium text-slate-900">{asset.fileName}</p>
                        {asset.notes && (
                          <p className="truncate text-xs text-slate-500">{asset.notes}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">
                        {asset.fileType}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600">
                        {formatBytes(asset.fileSizeBytes)}
                      </td>
                      <td className="max-w-[180px] truncate px-4 py-3 text-xs text-slate-600">
                        {linked || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {safeUrl ? (
                          <a
                            href={asset.googleDriveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                          >
                            Buka di Drive
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <span className="text-xs text-red-600">URL tidak valid</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        {confirmDeleteId === asset.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteAsset(asset.id);
                                setConfirmDeleteId(null);
                                onNotify('info', 'Metadata aset dihapus.');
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
                              onClick={() => openEdit(asset)}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                              aria-label="Edit aset"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(asset.id)}
                              className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              aria-label="Hapus aset"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#0B162C]">
                {editingId ? 'Edit Metadata Aset' : 'Catat Aset Google Drive'}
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
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama File *
                </label>
                <input
                  type="text"
                  required
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="contoh: rainy_cabin_2h_master.mp4"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Tipe File</label>
                  <select
                    value={fileType}
                    onChange={(e) => setFileType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {FILE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Ukuran (MB, opsional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={fileSizeMb}
                    onChange={(e) => setFileSizeMb(e.target.value)}
                    placeholder="mis. 24.5"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  URL Google Drive *
                </label>
                <input
                  type="url"
                  required
                  value={googleDriveUrl}
                  onChange={(e) => setGoogleDriveUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {drafts.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Tautkan ke Proyek (Opsional)
                  </label>
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
                <label className="mb-1 block text-xs font-medium text-slate-700">Catatan</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Resolusi, status revisi, atau versi export..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {formError}
                </div>
              )}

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
                  Simpan Metadata
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
