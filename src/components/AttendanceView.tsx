import { useMemo, useState } from 'react';
import { Check, CheckCheck, Download, Printer, RotateCcw, Search } from 'lucide-react';
import {
  ATTENDANCE_OPTIONS,
  AttendanceMap,
  AttendanceStatus,
  CLASS_LIST,
  ClassName,
  Member,
} from '../types';
import { downloadCSV, formatDateLongID, getTodayISO } from '../utils/format';

interface AttendanceViewProps {
  members: Member[];
  attendance: AttendanceMap;
  onSetAttendance: (date: string, memberId: string, status: AttendanceStatus | null) => void;
  onMarkAllPresent: (date: string, memberIds: string[], classLabel: string) => void;
  onClearDate: (date: string, memberIds: string[], classLabel: string) => void;
}

type ClassFilter = 'Semua' | ClassName;
type AttendanceTab = 'input' | 'rekap';

export function AttendanceView({
  members,
  attendance,
  onSetAttendance,
  onMarkAllPresent,
  onClearDate,
}: AttendanceViewProps) {
  const [activeTab, setActiveTab] = useState<AttendanceTab>('input');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO());
  const [classFilter, setClassFilter] = useState<ClassFilter>('Kelas A');
  const [searchQuery, setSearchQuery] = useState('');

  const classCounts = useMemo(() => {
    const counts: Record<ClassFilter, number> = {
      Semua: members.length,
      'Kelas A': 0,
      'Kelas B': 0,
      'Kelas C': 0,
    };
    members.forEach((m) => {
      counts[m.className] += 1;
    });
    return counts;
  }, [members]);

  const classMembers = useMemo(() => {
    if (classFilter === 'Semua') return members;
    return members.filter((m) => m.className === classFilter);
  }, [members, classFilter]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classMembers;
    return classMembers.filter(
      (m) => m.name.toLowerCase().includes(q) || m.className.toLowerCase().includes(q)
    );
  }, [classMembers, searchQuery]);

  const dayRecord = attendance[selectedDate] ?? {};

  const summary = useMemo(() => {
    const counts = {
      hadir: 0,
      alfa: 0,
      izin: 0,
      sakit: 0,
      tanpa_keterangan: 0,
      belum: 0,
    };
    classMembers.forEach((m) => {
      const st = dayRecord[m.id];
      if (st) counts[st] += 1;
      else counts.belum += 1;
    });
    return counts;
  }, [classMembers, dayRecord]);

  const recordedDates = useMemo(() => {
    return Object.keys(attendance)
      .filter((d) => Object.keys(attendance[d] ?? {}).length > 0)
      .sort()
      .reverse();
  }, [attendance]);

  const recapRows = useMemo(() => {
    return filteredMembers.map((member) => {
      let hadir = 0;
      let alfa = 0;
      let izin = 0;
      let sakit = 0;
      let tanpa_keterangan = 0;

      recordedDates.forEach((date) => {
        const st = attendance[date]?.[member.id];
        if (st === 'hadir') hadir += 1;
        else if (st === 'alfa') alfa += 1;
        else if (st === 'izin') izin += 1;
        else if (st === 'sakit') sakit += 1;
        else if (st === 'tanpa_keterangan') tanpa_keterangan += 1;
      });

      const total = hadir + alfa + izin + sakit + tanpa_keterangan;
      const pct = total > 0 ? Math.round((hadir / total) * 100) : 0;

      return { member, hadir, alfa, izin, sakit, tanpa_keterangan, total, pct };
    });
  }, [filteredMembers, recordedDates, attendance]);

  const handleExportCSV = () => {
    const slug = classFilter.toLowerCase().replace(/\s+/g, '-');
    if (activeTab === 'input') {
      const headers = ['No', 'Nama Siswa', 'Kelas', 'Tanggal', 'Status Kehadiran'];
      const rows = filteredMembers.map((m, idx) => {
        const st = dayRecord[m.id];
        const label =
          ATTENDANCE_OPTIONS.find((o) => o.key === st)?.label ?? 'Belum Diabsen';
        return [idx + 1, m.name, m.className, selectedDate, label];
      });
      downloadCSV(`kaskuu-absensi-${slug}-${selectedDate}.csv`, headers, rows);
    } else {
      const headers = [
        'No',
        'Nama Siswa',
        'Kelas',
        'Hadir',
        'Alfa',
        'Izin',
        'Sakit',
        'Tidak Ada Keterangan',
        'Persentase Hadir (%)',
      ];
      const rows = recapRows.map((r, idx) => [
        idx + 1,
        r.member.name,
        r.member.className,
        r.hadir,
        r.alfa,
        r.izin,
        r.sakit,
        r.tanpa_keterangan,
        r.pct,
      ]);
      downloadCSV(`kaskuu-rekap-absensi-${slug}.csv`, headers, rows);
    }
  };

  return (
    <div className="space-y-5">
      {/* Print header */}
      <div className="print-only mb-4 border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-[#0F2547]">
          Kaskuu — Daftar Absensi Siswa ({classFilter})
        </h1>
        <p className="mt-1 text-xs text-slate-600">
          {activeTab === 'input'
            ? `Tanggal: ${formatDateLongID(selectedDate)}`
            : `Rekap Kumulatif (${recordedDates.length} hari tercatat)`}
        </p>
      </div>

      {/* Mode tabs + controls */}
      <div className="no-print space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="inline-flex items-center gap-1 rounded-lg bg-[#EBF3FC] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('input')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'input'
                  ? 'bg-white text-[#0F2547] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F2547]'
              }`}
            >
              Isi Absensi Harian
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rekap')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'rekap'
                  ? 'bg-white text-[#0F2547] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F2547]'
              }`}
            >
              Rekap Absensi ({recordedDates.length} hari)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'input' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onMarkAllPresent(
                      selectedDate,
                      classMembers.map((m) => m.id),
                      classFilter
                    )
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F2547] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#163360] whitespace-nowrap"
                >
                  <CheckCheck className="h-4 w-4" aria-hidden="true" />
                  Tandai Semua Hadir
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onClearDate(
                      selectedDate,
                      classMembers.map((m) => m.id),
                      classFilter
                    )
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset Tanggal
                </button>
              </>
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
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Cetak Absen
            </button>
          </div>
        </div>

        {/* Class tabs + date + search */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(['Kelas A', 'Kelas B', 'Kelas C', 'Semua'] as ClassFilter[]).map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setClassFilter(cls)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  classFilter === cls
                    ? 'bg-white text-[#0F2547] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cls} ({classCounts[cls]})
              </button>
            ))}
          </div>

          {activeTab === 'input' && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Pilih tanggal absensi"
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums lg:w-44"
            />
          )}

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
              aria-label="Cari nama siswa"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>
        </div>
      </div>

      {/* Live summary strip for daily attendance */}
      {activeTab === 'input' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">Hadir</p>
            <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
              {summary.hadir}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">Alfa</p>
            <p className="mt-1 font-mono text-xl font-semibold text-red-700 tabular-nums">
              {summary.alfa}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">Izin</p>
            <p className="mt-1 font-mono text-xl font-semibold text-sky-700 tabular-nums">
              {summary.izin}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">Sakit</p>
            <p className="mt-1 font-mono text-xl font-semibold text-amber-700 tabular-nums">
              {summary.sakit}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">Tidak Ada Ket.</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-700 tabular-nums">
              {summary.tanpa_keterangan}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs text-slate-500">Belum Diabsen</p>
            <p className="mt-1 font-mono text-xl font-semibold text-slate-500 tabular-nums">
              {summary.belum}
            </p>
          </div>
        </div>
      )}

      {/* Main checklist table */}
      {activeTab === 'input' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <p className="text-xs text-slate-600">
              Absensi <span className="font-semibold text-slate-900">{classFilter}</span>{' '}
              · {formatDateLongID(selectedDate)}
            </p>
            <p className="no-print text-xs text-slate-500">
              Centang salah satu status kehadiran untuk setiap siswa
            </p>
          </div>

          {filteredMembers.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              Tidak ada siswa ditemukan untuk pencarian tersebut.
            </div>
          ) : (
            <div className="print-expand max-h-[620px] overflow-auto">
              <table className="print-table w-full text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-600">
                  <tr>
                    <th className="w-12 px-4 py-3">No</th>
                    <th className="min-w-[180px] px-4 py-3">Nama Siswa</th>
                    {classFilter === 'Semua' && <th className="px-3 py-3">Kelas</th>}
                    {ATTENDANCE_OPTIONS.map((opt) => (
                      <th
                        key={opt.key}
                        className="px-2 py-3 text-center whitespace-nowrap"
                      >
                        <span className="hidden xl:inline">{opt.label}</span>
                        <span className="xl:hidden">{opt.shortLabel}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMembers.map((member, idx) => {
                    const currentStatus = dayRecord[member.id];
                    return (
                      <tr key={member.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                          {member.name}
                        </td>
                        {classFilter === 'Semua' && (
                          <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                            {member.className}
                          </td>
                        )}
                        {ATTENDANCE_OPTIONS.map((opt) => {
                          const checked = currentStatus === opt.key;
                          return (
                            <td key={opt.key} className="px-2 py-2 text-center">
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={checked}
                                aria-label={`${member.name} — ${opt.label}`}
                                onClick={() =>
                                  onSetAttendance(
                                    selectedDate,
                                    member.id,
                                    checked ? null : opt.key
                                  )
                                }
                                className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                  checked
                                    ? opt.activeClass
                                    : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800'
                                }`}
                              >
                                <span
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                    checked
                                      ? opt.checkColor
                                      : 'border-slate-300 bg-white'
                                  }`}
                                  aria-hidden="true"
                                >
                                  {checked && <Check className="h-3 w-3 stroke-[3]" />}
                                </span>
                                <span className="hidden whitespace-nowrap 2xl:inline">
                                  {opt.shortLabel}
                                </span>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <p className="text-xs text-slate-600">
              Rekap kehadiran <span className="font-semibold text-slate-900">{classFilter}</span>{' '}
              dari <span className="font-mono font-semibold tabular-nums">{recordedDates.length}</span>{' '}
              tanggal yang tercatat
            </p>
            {CLASS_LIST.includes(classFilter as ClassName) && (
              <span className="text-xs text-slate-500">
                Total {classMembers.length} siswa
              </span>
            )}
          </div>

          {recapRows.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              Tidak ada data siswa untuk ditampilkan.
            </div>
          ) : (
            <div className="print-expand max-h-[620px] overflow-auto">
              <table className="print-table w-full text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-600">
                  <tr>
                    <th className="w-12 px-4 py-3">No</th>
                    <th className="min-w-[180px] px-4 py-3">Nama Siswa</th>
                    {classFilter === 'Semua' && <th className="px-3 py-3">Kelas</th>}
                    <th className="px-3 py-3 text-center text-emerald-700">Hadir</th>
                    <th className="px-3 py-3 text-center text-red-700">Alfa</th>
                    <th className="px-3 py-3 text-center text-sky-700">Izin</th>
                    <th className="px-3 py-3 text-center text-amber-700">Sakit</th>
                    <th className="px-3 py-3 text-center text-slate-700 whitespace-nowrap">
                      Tidak Ada Ket.
                    </th>
                    <th className="px-4 py-3 text-right">Persentase Hadir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recapRows.map((row, idx) => (
                    <tr key={row.member.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {row.member.name}
                      </td>
                      {classFilter === 'Semua' && (
                        <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                          {row.member.className}
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-center font-mono font-medium text-emerald-700 tabular-nums">
                        {row.hadir}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-medium text-red-700 tabular-nums">
                        {row.alfa}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-medium text-sky-700 tabular-nums">
                        {row.izin}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-medium text-amber-700 tabular-nums">
                        {row.sakit}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-medium text-slate-700 tabular-nums">
                        {row.tanpa_keterangan}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#0F2547] tabular-nums">
                        {row.pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
