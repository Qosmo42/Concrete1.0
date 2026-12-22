/**
 * Utilitas murni (Pure JavaScript Functions) untuk logika bisnis Bengkelin.
 * Tidak bergantung pada DOM maupun state komponen React sehingga mudah diuji secara unit.
 */

const rupiahsFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

/**
 * Mengubah angka biaya menjadi format mata uang Rupiah (IDR).
 * Kontrak:
 * - Seharusnya: Mengubah angka finite (atau string numerik valid) menjadi string IDR tanpa desimal.
 * - Tidak seharusnya: Menghasilkan "Rp NaN" atau melempar error saat input null, undefined, NaN, atau non-numerik (fallback ke "Rp 0").
 *
 * @param {number|string} nilai
 * @returns {string}
 */
export function formatRupiah(nilai) {
  if (nilai === null || nilai === undefined || nilai === "") {
    return rupiahsFormatter.format(0);
  }
  const angka = Number(nilai);
  if (!Number.isFinite(angka)) {
    return rupiahsFormatter.format(0);
  }
  return rupiahsFormatter.format(angka);
}

/**
 * Memvalidasi dan menormalisasi input form jadwal servis baru.
 * Kontrak:
 * - Seharusnya: Mengembalikan { valid: true, error: "", dataBersih } jika seluruh field wajib terisi,
 *   biaya berupa angka >= 0, serta menormalkan spasi & platNomor menjadi huruf kapital.
 * - Tidak seharusnya: Meloloskan input kosong/hanya spasi, biaya negatif/NaN, atau payload non-objek.
 *
 * @param {Object} data
 * @returns {{ valid: boolean, error: string, dataBersih: Object | null }}
 */
export function validasiFormServis(data) {
  if (!data || typeof data !== "object") {
    return {
      valid: false,
      error: "Data formulir tidak valid.",
      dataBersih: null,
    };
  }

  const kendaraan =
    typeof data.kendaraan === "string" ? data.kendaraan.trim() : "";
  const platNomor =
    typeof data.platNomor === "string"
      ? data.platNomor.trim().toUpperCase()
      : "";
  const layanan = typeof data.layanan === "string" ? data.layanan.trim() : "";
  const tanggal = typeof data.tanggal === "string" ? data.tanggal.trim() : "";
  const jenisMotor = data.jenisMotor?.trim?.();
  const bengkel = data.bengkel?.trim?.();

  const biayaRaw = data.biaya;
  const biayaKosong =
    biayaRaw === "" || biayaRaw === null || biayaRaw === undefined;

  if (!kendaraan || !platNomor || !layanan || biayaKosong || !tanggal) {
    return {
      valid: false,
      error: "Mohon lengkapi seluruh field formulir sebelum menyimpan jadwal.",
      dataBersih: null,
    };
  }

  const biayaAngka = Number(biayaRaw);
  if (!Number.isFinite(biayaAngka) || biayaAngka < 0) {
    return {
      valid: false,
      error: "Estimasi biaya harus berupa angka yang bernilai 0 atau lebih.",
      dataBersih: null,
    };
  }

  if (!jenisMotor || !bengkel) {
    return {
      valid: false,
      error: "Pilih jenis motor dan bengkel terlebih dahulu.",
      dataBersih: null,
    };
  }

  return {
    valid: true,
    error: "",
    dataBersih: {
      kendaraan,
      platNomor,
      jenisMotor,
      bengkel,
      layanan,
      biaya: biayaAngka,
      tanggal,
    },
  };
}

/**
 * Memfilter daftar jadwal servis berdasarkan kategori aktif dan kata kunci pencarian.
 * Kontrak:
 * - Seharusnya: Mengembalikan array baru berisi item yang cocok dengan kategori ("Semua", jenisMotor, atau status)
 *   dan mengandung kataKunci (case-insensitive) pada kendaraan, platNomor, layanan, atau bengkel, tanpa memutasi input.
 * - Tidak seharusnya: Melempar TypeError jika daftarServis bukan array atau jika properti item bernilai null/undefined.
 *
 * @param {Array<Object>} daftarServis
 * @param {string} [filterAktif="Semua"]
 * @param {string} [kataKunci=""]
 * @returns {Array<Object>}
 */
export function filterDaftarServis(
  daftarServis,
  filterAktif = "Semua",
  kataKunci = "",
) {
  if (!Array.isArray(daftarServis)) {
    return [];
  }

  const query =
    typeof kataKunci === "string" ? kataKunci.trim().toLowerCase() : "";

  return daftarServis.filter((item) => {
    if (!item || typeof item !== "object") return false;

    let cocokKategori = true;
    if (filterAktif === "Konvensional" || filterAktif === "Listrik") {
      cocokKategori = item.jenisMotor === filterAktif;
    } else if (filterAktif === "Dijadwalkan" || filterAktif === "Selesai") {
      cocokKategori = item.status === filterAktif;
    }

    if (!cocokKategori) return false;
    if (!query) return true;

    const targetTeks = [
      item.kendaraan,
      item.platNomor,
      item.layanan,
      item.bengkel,
    ]
      .filter((val) => typeof val === "string")
      .join(" ")
      .toLowerCase();

    return targetTeks.includes(query);
  });
}

// Draf baru menggantikan seluruh formulir, termasuk kolom yang tidak diketahui AI.
export function formDariDraf(draf = {}, peringatan = []) {
  return {
    kendaraan: draf.kendaraan ?? "",
    platNomor: draf.platNomor ?? "",
    jenisMotor: peringatan.includes("jenisMotor")
      ? ""
      : (draf.jenisMotor ?? ""),
    bengkel: draf.bengkel ?? "",
    layanan: draf.layanan ?? "",
    biaya: String(draf.biaya ?? ""),
    tanggal: draf.tanggal ?? "",
  };
}
