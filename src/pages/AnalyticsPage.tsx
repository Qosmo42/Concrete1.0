import { useMemo, useState } from 'react';
import { BarChart3, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { callAnalyzeMetrics, type MetricsReviewApiResponse } from '../lib/api';
import {
  BUSINESS_TYPES,
  PLATFORMS,
  type AnalyticsEntry,
  type BusinessType,
  type ContentDraft,
  type Platform,
} from '../types/studio';

interface AnalyticsPageProps {
  entries: AnalyticsEntry[];
  drafts: ContentDraft[];
  onSaveEntry: (
    entry: Omit<AnalyticsEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => void;
  onDeleteEntry: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AnalyticsPage({
  entries,
  drafts,
  onSaveEntry,
  onDeleteEntry,
  onNotify,
}: AnalyticsPageProps) {
  const [title, setTitle] = useState('');
  const [draftId, setDraftId] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('Affiliate Marketing');
  const [platform, setPlatform] = useState<Platform>('TikTok');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [views, setViews] = useState('');
  const [likes, setLikes] = useState('');
  const [comments, setComments] = useState('');
  const [shares, setShares] = useState('');
  const [clicks, setClicks] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [review, setReview] = useState<MetricsReviewApiResponse | null>(null);

  const totals = useMemo(() => {
    return entries.reduce(
      (acc, e) => ({
        views: acc.views + e.views,
        likes: acc.likes + e.likes,
        comments: acc.comments + e.comments,
        shares: acc.shares + e.shares,
        clicks: acc.clicks + e.clicks,
      }),
      { views: 0, likes: 0, comments: 0, shares: 0, clicks: 0 }
    );
  }, [entries]);

  const byPlatformData = useMemo(() => {
    return PLATFORMS.map((p) => {
      const subset = entries.filter((e) => e.platform === p);
      return {
        platform: p,
        Views: subset.reduce((s, x) => s + x.views, 0),
        Klik: subset.reduce((s, x) => s + x.clicks, 0),
      };
    }).filter((row) => row.Views > 0 || row.Klik > 0);
  }, [entries]);

  function handleSelectDraft(id: string) {
    setDraftId(id);
    const found = drafts.find((d) => d.id === id);
    if (found) {
      setTitle(found.title);
      setBusinessType(found.businessType);
      setPlatform(found.platform);
    }
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    onSaveEntry({
      draftId: draftId || null,
      title: title.trim(),
      businessType,
      platform,
      date,
      views: Math.max(0, Number(views) || 0),
      likes: Math.max(0, Number(likes) || 0),
      comments: Math.max(0, Number(comments) || 0),
      shares: Math.max(0, Number(shares) || 0),
      clicks: Math.max(0, Number(clicks) || 0),
      notes: notes.trim(),
    });
    setTitle('');
    setDraftId('');
    setViews('');
    setLikes('');
    setComments('');
    setShares('');
    setClicks('');
    setNotes('');
    onNotify('success', 'Data performa manual berhasil ditambahkan.');
  }

  async function handleAnalyze() {
    if (entries.length === 0) return;
    setAnalyzing(true);
    setAiError(null);
    try {
      const data = await callAnalyzeMetrics(entries);
      setReview(data);
      onNotify('success', 'Ringkasan evaluasi berbasis data nyata berhasil dibuat.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menganalisis data.';
      setAiError(msg);
      onNotify('error', msg);
    } finally {
      setAnalyzing(false);
    }
  }

  const engagementRate =
    totals.views > 0
      ? (((totals.likes + totals.comments + totals.shares) / totals.views) * 100).toFixed(2)
      : null;

  const ctr = totals.views > 0 ? ((totals.clicks / totals.views) * 100).toFixed(2) : null;

  return (
    <div className="space-y-6">
      <header className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C]">
          Analytics
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Masukkan data performa aktual dari dashboard platform Anda secara manual. Aplikasi ini
          tidak membuat statistik palsu atau mengambil data otomatis.
        </p>
      </header>

      {/* Manual Totals */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Views</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0B162C]">
            {totals.views.toLocaleString('id-ID')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Likes</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0B162C]">
            {totals.likes.toLocaleString('id-ID')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Komentar</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0B162C]">
            {totals.comments.toLocaleString('id-ID')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Share</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0B162C]">
            {totals.shares.toLocaleString('id-ID')}
          </p>
        </div>
        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Klik</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0B162C]">
            {totals.clicks.toLocaleString('id-ID')}
          </p>
          {engagementRate !== null && ctr !== null && (
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
              ER {engagementRate}% · CTR {ctr}%
            </p>
          )}
        </div>
      </section>

      {/* Manual input form */}
      <form
        onSubmit={handleAdd}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <h2 className="font-display text-base font-semibold text-[#0B162C]">
          Input Data Performa Manual
        </h2>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {drafts.length > 0 && (
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Pilih dari Draft (Opsional)
              </label>
              <select
                value={draftId}
                onChange={(e) => handleSelectDraft(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">-- Input manual bebas --</option>
                {drafts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={drafts.length > 0 ? 'lg:col-span-2' : 'lg:col-span-4'}>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Judul Konten *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nama video/posting yang sudah terbit"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Bisnis</label>
            <select
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value as BusinessType)}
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
              value={platform}
              onChange={(e) => setPlatform(e.target.value as Platform)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">Tanggal Data</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Views', val: views, set: setViews },
            { label: 'Likes', val: likes, set: setLikes },
            { label: 'Komentar', val: comments, set: setComments },
            { label: 'Share', val: shares, set: setShares },
            { label: 'Klik', val: clicks, set: setClicks },
          ].map((field) => (
            <div key={field.label}>
              <label className="mb-1 block text-xs font-medium text-slate-700">{field.label}</label>
              <input
                type="number"
                min={0}
                value={field.val}
                onChange={(e) => field.set(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan tambahan (opsional, mis. jam upload / variasi hook)"
            className="flex-1 min-w-[240px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Simpan Data
          </button>
        </div>
      </form>

      {/* Chart + AI Review (only when real user data exists) */}
      {entries.length > 0 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 font-display text-base font-semibold text-[#0B162C]">
              Views per Platform (Data Aktual Anda)
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byPlatformData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="platform" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="Views" fill="#0B162C" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Klik" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#0B162C]">
                  Ringkasan & Rekomendasi AI
                </h2>
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={analyzing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B162C] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#16294f] disabled:opacity-50 whitespace-nowrap"
                >
                  {analyzing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <BarChart3 className="h-3.5 w-3.5" />
                  )}
                  {analyzing ? 'Menganalisis...' : 'Analisis Data Saya'}
                </button>
              </div>

              {aiError && (
                <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {aiError}
                </div>
              )}

              {review ? (
                <div className="space-y-3 text-sm">
                  <p className="leading-relaxed text-slate-700">{review.summary}</p>
                  <div>
                    <p className="text-xs font-semibold text-[#0B162C]">Observasi Data</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-slate-700">
                      {review.observations.map((o, i) => (
                        <li key={i}>{o}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#0B162C]">Saran Langkah Berikutnya</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-slate-700">
                      {review.recommendations.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                    {review.dataCaveat}
                  </p>
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-slate-500">
                  Klik tombol <strong>Analisis Data Saya</strong> agar AI merangkum dan memberi
                  rekomendasi hanya berdasarkan {entries.length} entri yang benar-benar Anda
                  masukkan.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Entries Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {entries.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-800">Belum ada catatan performa</p>
            <p className="mt-1 text-xs text-slate-500">
              Grafik dan evaluasi AI akan muncul otomatis setelah Anda memasukkan minimal satu
              catatan performa manual di atas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-4 py-3">Konten</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-3 py-3 text-right">Views</th>
                  <th className="px-3 py-3 text-right">Likes</th>
                  <th className="px-3 py-3 text-right">Komentar</th>
                  <th className="px-3 py-3 text-right">Share</th>
                  <th className="px-3 py-3 text-right">Klik</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs tabular-nums text-slate-600">
                      {entry.date}
                    </td>
                    <td className="max-w-[220px] px-4 py-3">
                      <p className="truncate font-medium text-slate-900">{entry.title}</p>
                      <p className="truncate text-xs text-slate-500">{entry.businessType}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{entry.platform}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-800">
                      {entry.views.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-800">
                      {entry.likes.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-800">
                      {entry.comments.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-800">
                      {entry.shares.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-800">
                      {entry.clicks.toLocaleString('id-ID')}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      {confirmDeleteId === entry.id ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteEntry(entry.id);
                              setConfirmDeleteId(null);
                              onNotify('info', 'Catatan analytics dihapus.');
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
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                          aria-label="Hapus catatan"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
