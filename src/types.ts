export type ClassName = 'Kelas A' | 'Kelas B' | 'Kelas C';

export type PaymentStatus = 'lunas' | 'belum';

export type AttendanceStatus =
  | 'hadir'
  | 'alfa'
  | 'izin'
  | 'sakit'
  | 'tanpa_keterangan';

export type TransactionType = 'pemasukan' | 'pengeluaran';

export type ExpenseCategory =
  | 'Perlengkapan Kelas'
  | 'Konsumsi'
  | 'Kegiatan'
  | 'Fotokopi & Cetak'
  | 'Kebersihan'
  | 'Lainnya';

export type PageKey =
  | 'dashboard'
  | 'anggota'
  | 'absensi'
  | 'pemasukan'
  | 'pengeluaran'
  | 'rekap-iuran'
  | 'laporan';

export interface Member {
  id: string;
  name: string;
  className: ClassName;
  duesAmount: number;
  status: PaymentStatus;
  paymentDate?: string; // YYYY-MM-DD
}

export interface Transaction {
  id: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  sourceOrTitle: string; // Nama anggota/sumber (pemasukan) atau keterangan (pengeluaran)
  description: string; // Keterangan pembayaran (pemasukan) atau catatan tambahan
  category?: ExpenseCategory; // Untuk pengeluaran
  amount: number;
  memberId?: string; // Relasi opsional ke anggota saat bayar iuran
}

// Keyed by date (YYYY-MM-DD) -> memberId -> AttendanceStatus
export type AttendanceMap = Record<string, Record<string, AttendanceStatus>>;

export interface ToastMessage {
  id: string;
  message: string;
  variant: 'success' | 'info' | 'error';
}

export const CLASS_LIST: ClassName[] = ['Kelas A', 'Kelas B', 'Kelas C'];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Perlengkapan Kelas',
  'Konsumsi',
  'Kegiatan',
  'Fotokopi & Cetak',
  'Kebersihan',
  'Lainnya',
];

export const ATTENDANCE_OPTIONS: {
  key: AttendanceStatus;
  label: string;
  shortLabel: string;
  activeClass: string;
  checkColor: string;
}[] = [
  {
    key: 'hadir',
    label: 'Hadir',
    shortLabel: 'Hadir',
    activeClass: 'bg-emerald-50 border-emerald-600 text-emerald-800',
    checkColor: 'bg-emerald-600 border-emerald-600 text-white',
  },
  {
    key: 'alfa',
    label: 'Alfa',
    shortLabel: 'Alfa',
    activeClass: 'bg-red-50 border-red-600 text-red-800',
    checkColor: 'bg-red-600 border-red-600 text-white',
  },
  {
    key: 'izin',
    label: 'Izin',
    shortLabel: 'Izin',
    activeClass: 'bg-sky-50 border-sky-600 text-sky-900',
    checkColor: 'bg-sky-600 border-sky-600 text-white',
  },
  {
    key: 'sakit',
    label: 'Sakit',
    shortLabel: 'Sakit',
    activeClass: 'bg-amber-50 border-amber-600 text-amber-900',
    checkColor: 'bg-amber-600 border-amber-600 text-white',
  },
  {
    key: 'tanpa_keterangan',
    label: 'Tidak Ada Keterangan',
    shortLabel: 'Tdk Ket.',
    activeClass: 'bg-slate-100 border-slate-600 text-slate-900',
    checkColor: 'bg-slate-700 border-slate-700 text-white',
  },
];
