import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ClipboardCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AttendanceMap,
  CLASS_LIST,
  Member,
  PageKey,
  Transaction,
} from '../types';
import { formatDateID, formatRupiah, getTodayISO } from '../utils/format';

interface DashboardViewProps {
  members: Member[];
  transactions: Transaction[];
  attendance: AttendanceMap;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  onNavigate: (page: PageKey) => void;
}

export function DashboardView({
  members,
  transactions,
  attendance,
  totalIncome,
  totalExpense,
  balance,
  onNavigate,
}: DashboardViewProps) {
  const paidMembers = members.filter((m) => m.status === 'lunas').length;
  const unpaidMembers = members.length - paidMembers;
  const paymentPct =
    members.length > 0 ? Math.round((paidMembers / members.length) * 100) : 0;

  const recentTransactions = [...transactions]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 6);

  const today = getTodayISO();
  const todayMap = attendance[today] ?? {};
  const todayCounts = members.reduce(
    (acc, m) => {
      const st = todayMap[m.id];
      if (st === 'hadir') acc.hadir += 1;
      else if (st === 'alfa') acc.alfa += 1;
      else if (st === 'izin') acc.izin += 1;
      else if (st === 'sakit') acc.sakit += 1;
      else if (st === 'tanpa_keterangan') acc.tanpa_keterangan += 1;
      else acc.belum += 1;
      return acc;
    },
    { hadir: 0, alfa: 0, izin: 0, sakit: 0, tanpa_keterangan: 0, belum: 0 }
  );

  const classStats = CLASS_LIST.map((cls) => {
    const group = members.filter((m) => m.className === cls);
    const paid = group.filter((m) => m.status === 'lunas').length;
    const collected = group
      .filter((m) => m.status === 'lunas')
      .reduce((sum, m) => sum + m.duesAmount, 0);
    const target = group.reduce((sum, m) => sum + m.duesAmount, 0);
    const pct = group.length > 0 ? Math.round((paid / group.length) * 100) : 0;
    return { className: cls, total: group.length, paid, unpaid: group.length - paid, collected, target, pct };
  });

  // Expense category breakdown
  const expenseByCategory = transactions
    .filter((t) => t.type === 'pengeluaran')
    .reduce<Record<string, number>>((acc, tx) => {
      const cat = tx.category ?? 'Lainnya';
      acc[cat] = (acc[cat] ?? 0) + tx.amount;
      return acc;
    }, {});

  const categoryRows = Object.entries(expenseByCategory)
    .map(([category, amount]) => ({
      category,
      amount,
      pct: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const maxFlow = Math.max(totalIncome, totalExpense, Math.abs(balance), 1);

  return (
    <div className="space-y-6">
      {/* Primary financial balance strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[#0F2547] bg-[#0F2547] p-6 text-white">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-sky-100/90">Total Saldo Kas</span>
            <Wallet className="h-5 w-5 text-sky-300" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
            {formatRupiah(balance)}
          </p>
          <p className="mt-2 text-xs text-sky-200/80">
            Total Pemasukan dikurangi Total Pengeluaran
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Total Pemasukan</span>
            <ArrowDownLeft className="h-5 w-5 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-3xl">
            {formatRupiah(totalIncome)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {transactions.filter((t) => t.type === 'pemasukan').length} transaksi tercatat
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Total Pengeluaran</span>
            <ArrowUpRight className="h-5 w-5 text-red-600" aria-hidden="true" />
          </div>
          <p className="mt-3 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-3xl">
            {formatRupiah(totalExpense)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {transactions.filter((t) => t.type === 'pengeluaran').length} transaksi tercatat
          </p>
        </div>
      </div>

      {/* Member count & payment metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs font-medium text-slate-500">Jumlah Anggota Kelas</span>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {members.length}
            </p>
            <span className="text-xs text-slate-500">Kelas A, B, C</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs font-medium text-slate-500">Sudah Membayar</span>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
              {paidMembers}
            </p>
            <span className="font-mono text-xs font-medium text-emerald-700 tabular-nums">
              {paymentPct}% lunas
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs font-medium text-slate-500">Belum Membayar</span>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums">
              {unpaidMembers}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('rekap-iuran')}
              className="text-xs font-medium text-[#1E447D] hover:underline whitespace-nowrap"
            >
              Lihat rekap
            </button>
          </div>
        </div>
      </div>

      {/* Visual Cash Flow Comparison & Expense Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Grafik Arus Kas
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Perbandingan total pemasukan, pengeluaran, dan saldo akhir
            </p>
          </div>

          <div className="mt-5 space-y-5">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="font-medium text-slate-700">Pemasukan</span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {formatRupiah(totalIncome)}
                </span>
              </div>
              <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-[width] duration-300"
                  style={{ width: `${Math.round((totalIncome / maxFlow) * 100)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="font-medium text-slate-700">Pengeluaran</span>
                <span className="font-mono font-semibold text-red-700 tabular-nums">
                  {formatRupiah(totalExpense)}
                </span>
              </div>
              <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-red-600 transition-[width] duration-300"
                  style={{ width: `${Math.round((totalExpense / maxFlow) * 100)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="font-medium text-slate-700">Saldo Akhir</span>
                <span className="font-mono font-semibold text-[#0F2547] tabular-nums">
                  {formatRupiah(balance)}
                </span>
              </div>
              <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#EBF3FC]">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    balance >= 0 ? 'bg-[#0F2547]' : 'bg-red-700'
                  }`}
                  style={{ width: `${Math.round((Math.abs(balance) / maxFlow) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => onNavigate('pemasukan')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F2547] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#163360] whitespace-nowrap"
            >
              <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Catat Pemasukan
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pengeluaran')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              Catat Pengeluaran
            </button>
            <button
              type="button"
              onClick={() => onNavigate('absensi')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Isi Absensi
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pengeluaran per Kategori
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Proporsi penggunaan dana kas kelas
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pengeluaran')}
              className="text-xs font-medium text-[#1E447D] hover:underline whitespace-nowrap shrink-0"
            >
              Lihat detail
            </button>
          </div>

          {categoryRows.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Belum ada data pengeluaran.
            </p>
          ) : (
            <div className="mt-4 space-y-3.5">
              {categoryRows.map((row) => (
                <div key={row.category}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700">{row.category}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {formatRupiah(row.amount)} ({row.pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[#1E447D]"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Class breakdown & Today attendance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Ringkasan Iuran per Kelas
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Progres pembayaran anggota Kelas A, B, dan C
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('anggota')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E447D] hover:underline whitespace-nowrap shrink-0"
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Kelola anggota
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {classStats.map((stat) => (
              <div key={stat.className} className="py-4 first:pt-5 last:pb-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {stat.className}
                    </span>
                    <span className="text-xs text-slate-500">
                      {stat.total} siswa · {stat.paid} lunas · {stat.unpaid} belum
                    </span>
                  </div>
                  <span className="font-mono text-xs font-medium text-slate-700 tabular-nums">
                    {formatRupiah(stat.collected)} / {formatRupiah(stat.target)}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EBF3FC]">
                    <div
                      className="h-full rounded-full bg-[#0F2547] transition-[width] duration-300"
                      style={{ width: `${stat.pct}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-xs font-medium text-slate-700 tabular-nums">
                    {stat.pct}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Absensi Hari Ini
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">{formatDateID(today)}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('absensi')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E447D] hover:underline whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Isi absen
            </button>
          </div>

          <dl className="mt-4 divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Hadir</dt>
              <dd className="font-mono font-semibold text-emerald-700 tabular-nums">
                {todayCounts.hadir} siswa
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Alfa</dt>
              <dd className="font-mono font-semibold text-red-700 tabular-nums">
                {todayCounts.alfa} siswa
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Izin</dt>
              <dd className="font-mono font-semibold text-sky-700 tabular-nums">
                {todayCounts.izin} siswa
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Sakit</dt>
              <dd className="font-mono font-semibold text-amber-700 tabular-nums">
                {todayCounts.sakit} siswa
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Tidak Ada Keterangan</dt>
              <dd className="font-mono font-semibold text-slate-700 tabular-nums">
                {todayCounts.tanpa_keterangan} siswa
              </dd>
            </div>
            {todayCounts.belum > 0 && (
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500">Belum Diabsen</dt>
                <dd className="font-mono text-slate-500 tabular-nums">
                  {todayCounts.belum} siswa
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      {/* Recent transactions */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Transaksi Terbaru
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Enam pencatatan pemasukan dan pengeluaran terakhir
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('laporan')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1E447D] hover:underline whitespace-nowrap shrink-0"
          >
            Semua transaksi
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            Belum ada transaksi yang dicatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-6 py-3">Tanggal</th>
                  <th className="px-4 py-3">Sumber / Keterangan</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-6 py-3 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateID(tx.date)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{tx.sourceOrTitle}</p>
                      <p className="text-xs text-slate-500">
                        {tx.category ? `${tx.category} · ${tx.description}` : tx.description}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          tx.type === 'pemasukan' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran'}
                      </span>
                    </td>
                    <td
                      className={`px-6 py-3 text-right font-mono text-sm font-semibold whitespace-nowrap tabular-nums ${
                        tx.type === 'pemasukan' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {tx.type === 'pemasukan' ? '+' : '-'}
                      {formatRupiah(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
