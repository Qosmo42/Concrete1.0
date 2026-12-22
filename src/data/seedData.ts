import { AttendanceMap, AttendanceStatus, Member, Transaction } from '../types';
import { getRelativeISO } from '../utils/format';

const DEFAULT_DUES = 20000;

const KELAS_A_NAMES: string[] = [
  'Aditya Pratama',
  'Aisyah Rahma Putri',
  'Alif Ramadhan',
  'Amanda Safitri',
  'Ananda Rizky',
  'Angga Saputra',
  'Annisa Nurul Hidayah',
  'Arif Hidayat',
  'Aulia Azzahra',
  'Bagas Kurniawan',
  'Bela Puspita',
  'Bima Mahendra',
  'Cahya Permata',
  'Citra Dewi Lestari',
  'Daffa Alfarizi',
  'Damara Putri',
  'Deni Setiawan',
  'Dinda Aulia',
  'Eka Prasetyo',
  'Elsa Maharani',
  'Fajar Nugroho',
  'Farah Nabila',
  'Fikri Haikal',
  'Gita Kartika',
  'Hafiz Maulana',
  'Hana Salsabila',
  'Ilham Fauzi',
  'Indah Permatasari',
  'Iqbal Ramadhan',
  'Intan Melati',
];

const KELAS_B_NAMES: string[] = [
  'Jaka Santoso',
  'Jessica Tania',
  'Kamilah Zahra',
  'Kevin Wijaya',
  'Khairun Nisa',
  'Larasati Putri',
  'Lukman Hakim',
  'Luthfi Rahman',
  'Mawar Kusuma',
  'Miftahul Huda',
  'Mochamad Reihan',
  'Mutiara Sari',
  'Nabilah Syifa',
  'Naufal Akbar',
  'Nia Rahmawati',
  'Novita Sari',
  'Nurul Aini',
  'Oktavian Putra',
  'Puspita Anggraini',
  'Putra Wijaya',
  'Rafi Ahmad Fauzan',
  'Rahma Aulia',
  'Raka Aditya',
  'Rani Oktaviani',
  'Rayhan Pratama',
  'Rendy Kurniawan',
  'Rina Andriani',
  'Rizky Firmansyah',
  'Salsa Billa',
  'Sandi Gunawan',
];

const KELAS_C_NAMES: string[] = [
  'Sari Wulandari',
  'Satria Wibowo',
  'Selvi Marlina',
  'Shinta Dewi',
  'Siti Maryam',
  'Surya Darmawan',
  'Syifa Maulida',
  'Taufik Hidayat',
  'Teguh Santoso',
  'Tiara Anjani',
  'Tri Wahyuni',
  'Umar Faruq',
  'Vania Kartika',
  'Vina Oktavia',
  'Wahyu Setiawan',
  'Widia Astuti',
  'Wulan Dari',
  'Yoga Pratama',
  'Yolanda Sari',
  'Yuda Saputra',
  'Yuni Kartika',
  'Zahra Amalia',
  'Zaki Mubarak',
  'Zulfa Hidayah',
  'Abdi Negara',
  'Adelia Putri',
  'Agung Laksono',
  'Agustina Dewi',
  'Akbar Maulana',
  'Amelia Rosa',
];

function buildInitialMembers(): Member[] {
  const members: Member[] = [];

  KELAS_A_NAMES.forEach((name, idx) => {
    const isPaid = idx < 22;
    const daysAgo = -(idx % 12) - 1;
    members.push({
      id: `ka-${String(idx + 1).padStart(2, '0')}`,
      name,
      className: 'Kelas A',
      duesAmount: DEFAULT_DUES,
      status: isPaid ? 'lunas' : 'belum',
      paymentDate: isPaid ? getRelativeISO(daysAgo) : undefined,
    });
  });

  KELAS_B_NAMES.forEach((name, idx) => {
    const isPaid = idx < 19;
    const daysAgo = -((idx + 2) % 14) - 1;
    members.push({
      id: `kb-${String(idx + 1).padStart(2, '0')}`,
      name,
      className: 'Kelas B',
      duesAmount: DEFAULT_DUES,
      status: isPaid ? 'lunas' : 'belum',
      paymentDate: isPaid ? getRelativeISO(daysAgo) : undefined,
    });
  });

  KELAS_C_NAMES.forEach((name, idx) => {
    const isPaid = idx < 17;
    const daysAgo = -((idx + 1) % 10) - 1;
    members.push({
      id: `kc-${String(idx + 1).padStart(2, '0')}`,
      name,
      className: 'Kelas C',
      duesAmount: DEFAULT_DUES,
      status: isPaid ? 'lunas' : 'belum',
      paymentDate: isPaid ? getRelativeISO(daysAgo) : undefined,
    });
  });

  return members;
}

export const INITIAL_MEMBERS: Member[] = buildInitialMembers();

function buildInitialTransactions(members: Member[]): Transaction[] {
  const txs: Transaction[] = [];

  // Sinkronkan pemasukan iuran dari anggota yang berstatus lunas
  members.forEach((m) => {
    if (m.status === 'lunas' && m.paymentDate) {
      txs.push({
        id: `tx-dues-${m.id}`,
        type: 'pemasukan',
        date: m.paymentDate,
        sourceOrTitle: m.name,
        description: `Iuran Kas Bulan Ini (${m.className})`,
        amount: m.duesAmount,
        memberId: m.id,
      });
    }
  });

  // Pemasukan tambahan contoh
  txs.push({
    id: 'tx-in-extra-1',
    type: 'pemasukan',
    date: getRelativeISO(-10),
    sourceOrTitle: 'Dana Sisa Kepanitiaan',
    description: 'Pengembalian sisa dana acara perkenalan angkatan',
    amount: 150000,
  });

  // Pengeluaran contoh
  txs.push(
    {
      id: 'tx-out-1',
      type: 'pengeluaran',
      date: getRelativeISO(-9),
      sourceOrTitle: 'Pembelian spidol & penghapus papan tulis',
      description: '6 buah spidol hitam/biru dan 2 penghapus whiteboard untuk kelas',
      category: 'Perlengkapan Kelas',
      amount: 85000,
    },
    {
      id: 'tx-out-2',
      type: 'pengeluaran',
      date: getRelativeISO(-7),
      sourceOrTitle: 'Fotokopi modul praktikum & lembar tugas',
      description: 'Penggandaan materi untuk diskusi kelompok',
      category: 'Fotokopi & Cetak',
      amount: 135000,
    },
    {
      id: 'tx-out-3',
      type: 'pengeluaran',
      date: getRelativeISO(-5),
      sourceOrTitle: 'Air galon & tisu ruang kelas',
      description: 'Isi ulang 3 galon air minum dan 2 pak tisu',
      category: 'Kebersihan',
      amount: 68000,
    },
    {
      id: 'tx-out-4',
      type: 'pengeluaran',
      date: getRelativeISO(-2),
      sourceOrTitle: 'Konsumsi rapat koordinasi kelas',
      description: 'Snack ringan untuk rapat persiapan proyek akhir semester',
      category: 'Konsumsi',
      amount: 180000,
    }
  );

  return txs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export const INITIAL_TRANSACTIONS: Transaction[] = buildInitialTransactions(INITIAL_MEMBERS);

function buildInitialAttendance(members: Member[]): AttendanceMap {
  const today = getRelativeISO(0);
  const yesterday = getRelativeISO(-1);
  const lastWeek = getRelativeISO(-7);

  const generateDay = (seedOffset: number): Record<string, AttendanceStatus> => {
    const dayMap: Record<string, AttendanceStatus> = {};
    members.forEach((m, i) => {
      const mod = (i * 7 + seedOffset * 13) % 31;
      if (mod === 3) dayMap[m.id] = 'sakit';
      else if (mod === 9) dayMap[m.id] = 'izin';
      else if (mod === 19) dayMap[m.id] = 'alfa';
      else if (mod === 27) dayMap[m.id] = 'tanpa_keterangan';
      else dayMap[m.id] = 'hadir';
    });
    return dayMap;
  };

  return {
    [today]: generateDay(1),
    [yesterday]: generateDay(2),
    [lastWeek]: generateDay(3),
  };
}

export const INITIAL_ATTENDANCE: AttendanceMap = buildInitialAttendance(INITIAL_MEMBERS);
