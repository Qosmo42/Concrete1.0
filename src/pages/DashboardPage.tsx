import {
  ArrowRight,
  BotMessageSquare,
  CalendarDays,
  FilePenLine,
  FolderPlus,
  Lightbulb,
} from 'lucide-react';
import {
  BUSINESS_TYPES,
  PRODUCTION_STATUSES,
  type AnalyticsEntry,
  type BusinessType,
  type ContentDraft,
  type ModuleId,
  type ScheduleItem,
} from '../types/studio';

interface DashboardPageProps {
  creatorName: string;
  drafts: ContentDraft[];
  schedules: ScheduleItem[];
  analytics: AnalyticsEntry[];
  onNavigate: (moduleId: ModuleId, businessPreset?: BusinessType) => void;
  onSeedTemplates: () => void;
}

const ENGINE_META: Record<
  BusinessType,
  {
    shortDesc: string;
    deliverables: string;
    defaultLang: string;
  }
> = {
  'Affiliate Marketing': {
    shortDesc: 'Promosi produk tanpa wajah berbasis hook kuat, bukti penggunaan, dan CTA rapi.',
    deliverables: 'Ide produk · Hook 3 detik · Script · Variasi 4 platform',
    defaultLang: 'Bahasa Indonesia',
  },
  'Jasa Video AI': {
    shortDesc: 'Produksi konsep iklan video AI untuk UMKM dari brief klien hingga storyboard.',
    deliverables: 'Brief klien · Konsep iklan · Storyboard · Prompt visual',
    defaultLang: 'Bahasa Indonesia',
  },
  'YouTube ASMR & Musik USA': {
    shortDesc: 'Ambience suara alam dan musik instrumental orisinal untuk audiens Amerika Serikat.',
    deliverables: 'Konsep ambience · Prompt audio orisinal · SEO English · Jadwal',
    defaultLang: 'English (USA)',
  },
};

export function DashboardPage({
  creatorName,
  drafts,
  schedules,
  analytics,
  onNavigate,
  onSeedTemplates,
}: DashboardPageProps) {
  const waitingApproval = drafts.filter((d) => d.status === 'Menunggu Persetujuan').length;
  const publishedManual = drafts.filter((d) => d.status === 'Terbit').length;
  const totalViews = analytics.reduce((acc, a) => acc + a.views, 0);
  const totalClicks = analytics.reduce((acc, a) => acc + a.clicks, 0);

  const todayStr = new Date().toISOString().slice(0, 10);
  const upcomingSchedules = schedules
    .filter((s) => s.scheduledDate >= todayStr && s.status !== 'Terbit (Manual)')
    .slice(0, 5);

  const recentDrafts = drafts.slice(0, 6);

  return (
    <div className="space-y-8">
      {/* Opening workspace header */}
      <section className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-medium text-blue-700">Ringkasan Ruang Kerja</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0B162C] sm:text-3xl">
            Selamat datang, {creatorName}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
            Kelola seluruh alur produksi konten tanpa tampil di kamera untuk tiga mesin bisnis
            Anda. Seluruh angka di bawah dihitung langsung dari data lokal yang Anda simpan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('ai-manager')}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B162C] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#16294f] whitespace-nowrap shrink-0"
          >
            <BotMessageSquare className="h-4 w-4" />
            Buka AI Manager
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ide-konten')}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Lightbulb className="h-4 w-4" />
            Buat Ide Konten
          </button>
        </div>
      </section>

      {/* Honest KPI Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Draft Tersimpan</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#0B162C]">
            {drafts.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {waitingApproval} menunggu persetujuan · {publishedManual} ditandai terbit
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Jadwal Mendatang</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#0B162C]">
            {upcomingSchedules.length}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Dari total {schedules.length} entri kalender manual
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Views (Input Manual)</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#0B162C]">
            {totalViews.toLocaleString('id-ID')}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {analytics.length > 0
              ? `Berdasarkan ${analytics.length} catatan performa Anda`
              : 'Belum ada data manual dimasukkan'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Klik (Input Manual)</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[#0B162C]">
            {totalClicks.toLocaleString('id-ID')}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {totalViews > 0
              ? `CTR manual: ${((totalClicks / totalViews) * 100).toFixed(2)}%`
              : 'Catat performa nyata di menu Analytics'}
          </p>
        </div>
      </section>

      {/* Three Business Engines */}
      <section>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-[#0B162C]">
            Tiga Mesin Bisnis
          </h2>
          <span className="text-xs text-slate-500">TikTok · Instagram · YouTube · Facebook</span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {BUSINESS_TYPES.map((type) => {
            const meta = ENGINE_META[type];
            const count = drafts.filter((d) => d.businessType === type).length;
            return (
              <div
                key={type}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-[#0B162C]">
                      {type}
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {count} draft
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{meta.shortDesc}</p>
                  <p className="mt-3 text-xs text-slate-500">{meta.deliverables}</p>
                  <p className="mt-1 text-xs text-slate-500">Bahasa default: {meta.defaultLang}</p>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => onNavigate('ide-konten', type)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
                  >
                    Buat Ide
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('script-writer', type)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-[#0B162C] whitespace-nowrap"
                  >
                    <FilePenLine className="h-3.5 w-3.5" />
                    Script Writer
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pipeline + Schedule split */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Recent Drafts Table */}
        <div className="rounded-xl border border-slate-200 bg-white xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-[#0B162C]">
              Draft Produksi Terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('produksi')}
              className="text-sm font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Kelola semua draft
            </button>
          </div>

          {recentDrafts.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-800">Belum ada draft tersimpan</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                Mulai dari Generator Ide Konten atau Script Writer, atau buat 3 template kerangka
                awal berstatus Ide untuk mencoba alur kerja produksi.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('ide-konten')}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <Lightbulb className="h-4 w-4" />
                  Buka Generator Ide
                </button>
                <button
                  type="button"
                  onClick={onSeedTemplates}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <FolderPlus className="h-4 w-4" />
                  Muat 3 Template Ide Awal
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Judul Konten</th>
                    <th className="px-4 py-3">Bisnis</th>
                    <th className="px-4 py-3">Platform</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Diperbarui</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentDrafts.map((draft) => (
                    <tr key={draft.id} className="hover:bg-slate-50/70">
                      <td className="max-w-[260px] truncate px-5 py-3 font-medium text-slate-900">
                        {draft.title}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {draft.businessType}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {draft.platform}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        {draft.status}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                        {new Date(draft.updatedAt).toLocaleDateString('id-ID')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Upcoming schedule & status breakdown */}
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#0B162C]">
                Jadwal Terdekat
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('kalender')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Kalender
              </button>
            </div>

            {upcomingSchedules.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500">
                Belum ada jadwal mendatang. Tambahkan rencana upload manual di menu Kalender Konten.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {upcomingSchedules.map((sch) => (
                  <li key={sch.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="truncate text-sm font-medium text-slate-900">{sch.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      {sch.scheduledDate} · {sch.scheduledTime} · {sch.platform}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 font-display text-base font-semibold text-[#0B162C]">
              Distribusi Status
            </h2>
            <ul className="space-y-2 text-sm">
              {PRODUCTION_STATUSES.map((status) => {
                const count = drafts.filter((d) => d.status === status).length;
                return (
                  <li key={status} className="flex items-center justify-between text-slate-600">
                    <span>{status}</span>
                    <span className="font-mono text-xs font-medium tabular-nums text-slate-900">
                      {count}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
