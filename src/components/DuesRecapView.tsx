import { useMemo, useState } from 'react';
import { Check, Search, Undo2 } from 'lucide-react';
import { CLASS_LIST, ClassName, Member, PaymentStatus } from '../types';
import { formatDateID, formatRupiah, getTodayISO } from '../utils/format';

interface DuesRecapViewProps {
  members: Member[];
  onMarkPaid: (member: Member, paymentDate: string) => void;
  onMarkUnpaid: (member: Member) => void;
}

type ClassFilter = 'Semua' | ClassName;
type StatusFilter = 'semua' | PaymentStatus;

export function DuesRecapView({
  members,
  onMarkPaid,
  onMarkUnpaid,
}: DuesRecapViewProps) {
  const [classFilter, setClassFilter] = useState<ClassFilter>('Semua');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());

  const scopedMembers = useMemo(() => {
    if (classFilter === 'Semua') return members;
    return members.filter((m) => m.className === classFilter);
  }, [members, classFilter]);

  const paidCount = scopedMembers.filter((m) => m.status === 'lunas').length;
  const unpaidCount = scopedMembers.length - paidCount;
  const totalCollected = scopedMembers
    .filter((m) => m.status === 'lunas')
    .reduce((sum, m) => sum + m.duesAmount, 0);
  const totalTarget = scopedMembers.reduce((sum, m) => sum + m.duesAmount, 0);
  const totalRemaining = totalTarget - totalCollected;
  const percentage =
    scopedMembers.length > 0
      ? Math.round((paidCount / scopedMembers.length) * 100)
      : 0;

  const displayedMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedMembers.filter((m) => {
      if (statusFilter !== 'semua' && m.status !== statusFilter) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scopedMembers, statusFilter, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Recap metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Iuran Terkumpul</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatRupiah(totalCollected)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Dari target {formatRupiah(totalTarget)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Sisa Belum Terkumpul</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {formatRupiah(totalRemaining)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{unpaidCount} siswa belum lunas</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Sudah / Belum Bayar</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {paidCount} / {scopedMembers.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {classFilter === 'Semua' ? 'Seluruh kelas' : classFilter}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-baseline justify-between">
            <p className="text-xs font-medium text-slate-500">Persentase Pembayaran</p>
            <span className="font-mono text-lg font-semibold text-[#0F2547] tabular-nums">
              {percentage}%
            </span>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EBF3FC]">
            <div
              className="h-full rounded-full bg-[#0F2547] transition-[width] duration-300"
              style={{ width: `${percentage}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {percentage === 100 ? 'Seluruh iuran sudah lunas' : 'Dalam proses pengumpulan'}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#EBF3FC] p-1">
            {(['Semua', ...CLASS_LIST] as ClassFilter[]).map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setClassFilter(cls)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  classFilter === cls
                    ? 'bg-white text-[#0F2547] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F2547]'
                }`}
              >
                {cls}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="quick-pay-date"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Tanggal bayar otomatis:
            </label>
            <input
              id="quick-pay-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { key: 'semua', label: `Semua (${scopedMembers.length})` },
                { key: 'lunas', label: `Sudah Bayar (${paidCount})` },
                { key: 'belum', label: `Belum Bayar (${unpaidCount})` },
              ] as { key: StatusFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama siswa..."
              aria-label="Cari nama siswa pada rekap iuran"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>
        </div>
      </div>

      {/* Recap table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {displayedMembers.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Tidak ada data anggota yang sesuai dengan filter.
          </div>
        ) : (
          <div className="max-h-[620px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-500">
                <tr>
                  <th className="w-12 px-5 py-3">No</th>
                  <th className="px-4 py-3">Nama Anggota</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3 text-right">Iuran</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Tanggal Pembayaran</th>
                  <th className="px-5 py-3 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedMembers.map((member, idx) => (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {member.name}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {member.className}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-800 whitespace-nowrap tabular-nums">
                      {formatRupiah(member.duesAmount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          member.status === 'lunas'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {member.status === 'lunas' ? 'Sudah Bayar' : 'Belum Bayar'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {member.status === 'lunas' ? formatDateID(member.paymentDate) : '-'}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {member.status === 'belum' ? (
                        <button
                          type="button"
                          onClick={() => onMarkPaid(member, paymentDate || getTodayISO())}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0F2547] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#163360]"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Catat Bayar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onMarkUnpaid(member)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
                        >
                          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Batalkan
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
