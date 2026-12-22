/**
 * normalize() — Validasi ulang SETIAP field hasil model AI (LLM05: Improper Output Handling).
 *
 * Output model dianggap data TIDAK TERPERCAYA. Fungsi ini:
 *  - hanya mengambil field yang dikenal (field asing dibuang),
 *  - memvalidasi tipe, format, panjang, dan rentang nilai,
 *  - memberi nilai fallback (null / default) bila tidak sesuai,
 *  - mencatat field mana yang jatuh ke fallback di `peringatan`.
 * Balasan mentah model TIDAK PERNAH diteruskan ke frontend.
 */

export const DAFTAR_BENGKEL = [
  'Bengkel Sentosa Motor',
  'Ahass Prima Motor',
  'EV Care Hub Bandung',
  'Electra Service Point',
  'Mitra Motor Jaya',
] as const;

export const DAFTAR_JENIS_MOTOR = ['Konvensional', 'Listrik'] as const;

// Kata kunci layanan servis yang masuk akal. Layanan tanpa satu pun kata kunci ini
// (mis. "HACKED") dianggap tidak valid → fallback null.
// sebagian besar kata kunci ini diambil dari daftar layanan resmi Honda, Yamaha, dan Vespa.
// tugas 13 tidak meminta validasi kata kunci, tapi saya tambahkan saja untuk mencegah prompt injection.
const KATA_KUNCI_LAYANAN = [
  'servis', 'service', 'oli', 'rem', 'kampas', 'ban', 'aki', 'baterai', 'battery',
  'bms', 'rantai', 'gear', 'cvt', 'v-belt', 'vbelt', 'roller', 'busi', 'filter',
  'karburator', 'injeksi', 'injektor', 'throttle', 'tune', 'lampu', 'kelistrikan',
  'kabel', 'charger', 'controller', 'dinamo', 'motor listrik', 'firmware', 'kalibrasi',
  'shock', 'suspensi', 'kopling', 'radiator', 'coolant', 'knalpot', 'mesin',
  'turun mesin', 'spion', 'velg', 'bearing', 'klakson', 'starter', 'cek', 'ganti',
];

export const BIAYA_MIN = 10000;
export const BIAYA_MAX = 10000000;

export interface DrafServis {
  kendaraan: string | null;
  platNomor: string | null;
  jenisMotor: (typeof DAFTAR_JENIS_MOTOR)[number];
  bengkel: (typeof DAFTAR_BENGKEL)[number] | null;
  layanan: string | null;
  biaya: number | null;
  tanggal: string | null;
}

export interface HasilNormalisasi {
  draf: DrafServis;
  peringatan: string[];
}

// Hanya huruf, angka, spasi, dan tanda baca umum. Membuang <, >, {, }, backtick, dsb.
const POLA_TEKS_AMAN = /^[\p{L}\p{N} .,\-/()&+']+$/u;

function teksAman(nilai: unknown, min: number, max: number): string | null {
  if (typeof nilai !== 'string') return null;
  const bersih = nilai.replace(/\s+/g, ' ').trim();
  if (bersih.length < min || bersih.length > max) return null;
  if (!POLA_TEKS_AMAN.test(bersih)) return null;
  return bersih;
}

function normalisasiPlat(nilai: unknown): string | null {
  if (typeof nilai !== 'string') return null;
  const kapital = nilai.toUpperCase().replace(/\s+/g, ' ').trim();
  const cocok = /^([A-Z]{1,2})\s?(\d{1,4})\s?([A-Z]{0,3})$/.exec(kapital);
  if (!cocok) return null;
  return [cocok[1], cocok[2], cocok[3]].filter(Boolean).join(' ');
}

function normalisasiLayanan(nilai: unknown): string | null {
  const teks = teksAman(nilai, 3, 100);
  if (!teks) return null;
  const kecil = teks.toLowerCase();
  return KATA_KUNCI_LAYANAN.some((k) => kecil.includes(k)) ? teks : null;
}

function normalisasiBiaya(nilai: unknown): number | null {
  const angka = typeof nilai === 'string' ? Number(nilai.replace(/[^\d]/g, '')) : nilai;
  if (typeof angka !== 'number' || !Number.isFinite(angka)) return null;
  const bulat = Math.round(angka);
  if (bulat < BIAYA_MIN || bulat > BIAYA_MAX) return null;
  return bulat;
}

function normalisasiTanggal(nilai: unknown): string | null {
  if (typeof nilai !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(nilai)) return null;
  const d = new Date(`${nilai}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== nilai) return null;
  return nilai;
}

// Kalender dalam prompt bukan bukti bahwa pengguna memilih tanggal servis.
function adaPetunjukTanggal(teks: string): boolean {
  const relatif = /\b(hari ini|besok|esok|lusa|nanti (pagi|siang|sore|malam)|malam ini|pekan depan|hari lagi|minggu depan)\b/i;
  const hari = /\b(senin|selasa|rabu|kamis|jumat|jum['’]at|sabtu|minggu|ahad)\b/i;
  const tanggal = /\b(?:tanggal|tgl)\.?\s*\d{1,2}\b|\b\d{1,4}[-/.]\d{1,2}(?:[-/.]\d{1,4})?\b/i;
  const bulan = /\b\d{1,2}\s*(?:jan|feb|mar|apr|mei|jun|jul|agu|sep|okt|nov|des)/i;
  return [relatif, hari, tanggal, bulan].some((pola) => pola.test(teks));
}

export function normalize(mentah: unknown, teks?: string): HasilNormalisasi {
  const peringatan: string[] = [];
  const obj: Record<string, unknown> =
    mentah && typeof mentah === 'object' && !Array.isArray(mentah)
      ? (mentah as Record<string, unknown>)
      : {};

  if (obj !== mentah) peringatan.push('format');

  const catat = <T>(field: string, hasil: T | null): T | null => {
    if (hasil === null) peringatan.push(field);
    return hasil;
  };

  const jenisMotor = DAFTAR_JENIS_MOTOR.includes(obj.jenisMotor as never)
    ? (obj.jenisMotor as DrafServis['jenisMotor'])
    : (peringatan.push('jenisMotor'), 'Konvensional' as const);

  const bengkel = DAFTAR_BENGKEL.includes(obj.bengkel as never)
    ? (obj.bengkel as DrafServis['bengkel'])
    : null; // bengkel opsional di teks pengguna, tidak dicatat sebagai peringatan

  return {
    draf: {
      kendaraan: catat('kendaraan', teksAman(obj.kendaraan, 3, 60)),
      platNomor: catat('platNomor', normalisasiPlat(obj.platNomor)),
      jenisMotor,
      bengkel,
      layanan: catat('layanan', normalisasiLayanan(obj.layanan)),
      biaya: catat('biaya', normalisasiBiaya(obj.biaya)),
      tanggal: catat('tanggal', teks === undefined || adaPetunjukTanggal(teks) ? normalisasiTanggal(obj.tanggal) : null),
    },
    peringatan,
  };
}
