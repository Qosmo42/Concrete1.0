export type ExamChoice = "a" | "b" | "c" | "d";

export type ExamPartId = "A" | "B" | "C" | "D" | "E";

export interface ExamChoiceQuestion {
  no: number;
  teks: string;
  romaji: string;
  arti: string;
  pilihan: Record<ExamChoice, string>;
  jawaban: ExamChoice;
  penjelasan: string;
  /** Untuk bagian B: kata dasar (bentuk kamus) yang harus diubah. */
  kataDasar?: string;
  artiKataDasar?: string;
  /** Untuk bagian D: nomor paragraf (1 atau 2). */
  paragraf?: number;
}

export interface ExamChoicePart {
  id: "A" | "B" | "C" | "D";
  judul: string;
  instruksiJp: string;
  instruksiId: string;
  soal: ExamChoiceQuestion[];
}

export interface ExamEssaySentence {
  no: number;
  indonesia: string;
  /** Jawaban model dalam hiragana. */
  model: string;
  /** Kelompok kosakata wajib; tiap kelompok berisi varian yang diterima. */
  kosakata: string[][];
  /** Kelompok partikel wajib; satu karakter per kelompok. */
  partikel: string[][];
  /** Kelompok bentuk kata kerja/sifat wajib. */
  bentuk: string[][];
  /** Kata bantu untuk pemenggalan jawaban siswa (tidak dinilai). */
  kataTambahan: string[];
  skorMaks: number;
}

export interface ExamEssayPart {
  id: "E";
  judul: string;
  instruksiJp: string;
  instruksiId: string;
  teksIndonesia: string;
  skorMaks: number;
  kalimat: ExamEssaySentence[];
}

export interface ExamSet {
  parts: ExamChoicePart[];
  essay: ExamEssayPart;
}

export interface EssayPerbaikan {
  salah: string;
  benar: string;
  alasan: string;
}

export interface EssaySentenceResult {
  no: number;
  indonesia: string;
  /** Hiragana hasil konversi jawaban siswa. */
  transkripsi: string;
  romajiSiswa: string;
  skor: number;
  skorMaks: number;
  benar: string[];
  kurang: string[];
  perbaikan: EssayPerbaikan[];
  benarHiragana: string;
  benarRomaji: string;
}

export interface EssayResult {
  perKalimat: EssaySentenceResult[];
  skorTotal: number;
  skorMaks: number;
  catatanUmum: string;
}
