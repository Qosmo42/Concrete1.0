import { useEffect, useMemo, useState } from 'react';
import { Download, Printer, RotateCcw, Search } from 'lucide-react';
import { CLASS_LIST, Member, Transaction, TransactionType } from '../types';
import {
  downloadCSV,
  formatDateID,
  formatDateLongID,
  formatRupiah,
  getTodayISO,
} from '../utils/format';

interface ReportViewProps {
  members: Member[];
  transactions: Transaction[];
  totalIncome: number;
  totalExpense: number;
  balance: number;
}

export function ReportView({
  members,
  transactions,
  totalIncome,
  totalExpense,
  balance,
}: ReportViewProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [typeFilter, setTypeFilter] = useState<'semua' | TransactionType>('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [treasurerName, setTreasurerName] = useState(() => {
    try {
      return window.localStorage.getItem('kaskuu_treasurer_name') ?? '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('kaskuu_treasurer_name', treasurerName);
    } catch {
      // Ignore storage errors
    }
  }, [treasurerName]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (startDate && tx.date < startDate) return false;
        if (endDate && tx.date > endDate) return false;
        if (typeFilter !== 'semua' && tx.type !== typeFilter) return false;
        if (q) {
          const hay = `${tx.sourceOrTitle} ${tx.description} ${tx.category ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [transactions, startDate, endDate, typeFilter, searchQuery]);

  const filteredIncome = useMemo(
    () =>
      filteredTransactions
        .filter((t) => t.type === 'pemasukan')
        .reduce((sum, t) => sum + t.amount, 0),
    [filteredTransactions]
  );

  const filteredExpense = useMemo(
    () =>
      filteredTransactions
        .filter((t) => t.type === 'pengeluaran')
        .reduce((sum, t) => sum + t.amount, 0),
    [filteredTransactions]
  );

  const filteredBalance = filteredIncome - filteredExpense;
  const hasActiveFilter = Boolean(startDate || endDate || typeFilter !== 'semua' || searchQuery);

  const classRecap = useMemo(() => {
    return CLASS_LIST.map((cls) => {
      const list = members.filter((m) => m.className === cls);
      const paid = list.filter((m) => m.status === 'lunas').length;
      const collected = list
        .filter((m) => m.status === 'lunas')
        .reduce((sum, m) => sum + m.duesAmount, 0);
      const target = list.reduce((sum, m) => sum + m.duesAmount, 0);
      const pct = list.length > 0 ? Math.round((paid / list.length) * 100) : 0;
      return { className: cls, total: list.length, paid, unpaid: list.length - paid, collected, target, pct };
    });
  }, [members]);

  const clearFilters = () => {
    setStartDate('');
    setEndDate('');
    setTypeFilter('semua');
    setSearchQuery('');
  };

  const handleExportCSV = () => {
    const headers = [
      'No',
      'Tanggal',
      'Nama / Sumber',
      'Keterangan',
      'Kategori',
      'Jenis',
      'Pemasukan (Rp)',
      'Pengeluaran (Rp)',
    ];
    const rows = filteredTransactions.map((tx, idx) => [
      idx + 1,
      tx.date,
      tx.sourceOrTitle,
      tx.description,
      tx.category ?? '-',
      tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
      tx.type === 'pemasukan' ? tx.amount : 0,
      tx.type === 'pengeluaran' ? tx.amount : 0,
    ]);
    downloadCSV(`kaskuu-laporan-keuangan-${getTodayISO()}.csv`, headers, rows);
  };

  return (
    <div className="print-container space-y-6">
      {/* Print-only formal report heading */}
      <div className="print-only border-b-2 border-[#0F2547] pb-4">
        <h1 className="text-xl font-bold text-[#0F2547]">
          Laporan Keuangan Kas Kelas — Kaskuu
        </h1>
        <p className="mt-1 text-xs text-slate-600">
          Dicetak pada: {formatDateLongID(getTodayISO())}
          {(startDate || endDate) &&
            ` · Periode: ${startDate ? formatDateID(startDate) : 'Awal'} s.d. ${
              endDate ? formatDateID(endDate) : 'Sekarang'
            }`}
        </p>
      </div>

      {/* Filter toolbar */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Filter Laporan</h2>
            <p className="text-xs text-slate-500">
              Saring riwayat transaksi berdasarkan tanggal, jenis, atau kata kunci
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Filter
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Unduh CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#0F2547] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#163360] whitespace-nowrap"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Cetak Laporan
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama / keterangan..."
              aria-label="Cari transaksi pada laporan"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'semua' | TransactionType)}
            aria-label="Filter jenis transaksi"
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
          >
            <option value="semua">Semua Jenis Transaksi</option>
            <option value="pemasukan">Hanya Pemasukan</option>
            <option value="pengeluaran">Hanya Pengeluaran</option>
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Dari tanggal"
            title="Dari tanggal"
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums"
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="Sampai tanggal"
            title="Sampai tanggal"
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums"
          />
        </div>

        <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
          <label
            htmlFor="treasurer-name"
            className="text-xs font-medium text-slate-600 whitespace-nowrap"
          >
            Nama Bendahara (untuk tanda tangan cetak):
          </label>
          <input
            id="treasurer-name"
            type="text"
            value={treasurerName}
            onChange={(e) => setTreasurerName(e.target.value)}
            placeholder="Contoh: Dindhea Aulia"
            className="min-h-[36px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 sm:max-w-xs"
          />
        </div>
      </div>

      {/* Summary totals */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            {hasActiveFilter ? 'Pemasukan (Hasil Filter)' : 'Total Pemasukan'}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatRupiah(hasActiveFilter ? filteredIncome : totalIncome)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            {hasActiveFilter ? 'Pengeluaran (Hasil Filter)' : 'Total Pengeluaran'}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {formatRupiah(hasActiveFilter ? filteredExpense : totalExpense)}
          </p>
        </div>

        <div className="rounded-xl border border-[#0F2547] bg-[#0F2547] p-5 text-white">
          <p className="text-xs font-medium text-sky-100/90">
            {hasActiveFilter ? 'Selisih Periode Filter' : 'Saldo Akhir'}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {formatRupiah(hasActiveFilter ? filteredBalance : balance)}
          </p>
        </div>
      </div>

      {/* Class dues recap table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Rekap Pembayaran Iuran per Kelas
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="print-table w-full text-left text-sm">
            <thead className="bg-[#F8FAFC] text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">Kelas</th>
                <th className="px-4 py-3 text-right">Jumlah Siswa</th>
                <th className="px-4 py-3 text-right">Sudah Bayar</th>
                <th className="px-4 py-3 text-right">Belum Bayar</th>
                <th className="px-4 py-3 text-right">Terkumpul</th>
                <th className="px-6 py-3 text-right">Persentase</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classRecap.map((row) => (
                <tr key={row.className}>
                  <td className="px-6 py-3 font-medium text-slate-900">{row.className}</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                    {row.total}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">
                    {row.paid}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-amber-700 tabular-nums">
                    {row.unpaid}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                    {formatRupiah(row.collected)}
                  </td>
                  <td className="px-6 py-3 text-right font-mono font-semibold text-[#0F2547] tabular-nums">
                    {row.pct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Transaction ledger */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-baseline justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Riwayat Transaksi Lengkap
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {filteredTransactions.length} transaksi
          </span>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Tidak ada transaksi yang sesuai dengan filter laporan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="print-table w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs font-medium text-slate-500">
                <tr>
                  <th className="w-12 px-5 py-3">No</th>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Nama / Keterangan</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3 text-right">Pemasukan</th>
                  <th className="px-6 py-3 text-right">Pengeluaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransactions.map((tx, idx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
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
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 whitespace-nowrap tabular-nums">
                      {tx.type === 'pemasukan' ? formatRupiah(tx.amount) : '-'}
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-red-700 whitespace-nowrap tabular-nums">
                      {tx.type === 'pengeluaran' ? formatRupiah(tx.amount) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-[#F8FAFC] font-semibold">
                <tr>
                  <td colSpan={4} className="px-5 py-3 text-right text-xs text-slate-700">
                    Total {hasActiveFilter ? '(Hasil Filter)' : 'Keseluruhan'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700 whitespace-nowrap tabular-nums">
                    {formatRupiah(filteredIncome)}
                  </td>
                  <td className="px-6 py-3 text-right font-mono text-red-700 whitespace-nowrap tabular-nums">
                    {formatRupiah(filteredExpense)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Print-only signature block */}
      <div className="print-only mt-10 flex justify-end">
        <div className="w-56 text-center text-xs text-slate-700">
          <p>{formatDateLongID(getTodayISO())}</p>
          <p className="mt-1 font-medium">Bendahara Kelas,</p>
          <div className="h-16" />
          <p className="border-t border-slate-400 pt-1 font-medium">
            {treasurerName.trim() ? treasurerName.trim() : '( ______________________ )'}
          </p>
        </div>
      </div>
    </div>
  );
}
