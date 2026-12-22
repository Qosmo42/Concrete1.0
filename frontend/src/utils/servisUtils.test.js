import { describe, expect, it } from "vitest";
import {
  formDariDraf,
  filterDaftarServis,
  formatRupiah,
  validasiFormServis,
} from "./servisUtils";

describe("formatRupiah", () => {
  it("memformat angka normal menjadi format mata uang IDR tanpa desimal (happy path)", () => {
    // Arrange
    const nilai = 175000;

    // Act
    const hasil = formatRupiah(nilai);

    // Assert
    expect(hasil).toMatch(/^Rp\s?175\.000$/);
  });

  it("menerima string numerik yang valid dan memformatnya dengan benar (edge case)", () => {
    // Arrange
    const nilai = "85000";

    // Act
    const hasil = formatRupiah(nilai);

    // Assert
    expect(hasil).toMatch(/^Rp\s?85\.000$/);
  });

  it("mengembalikan Rp 0 ketika menerima nilai null, undefined, atau NaN (input tidak valid)", () => {
    // Arrange
    const inputNull = null;
    const inputUndefined = undefined;
    const inputNaN = Number.NaN;

    // Act
    const hasilNull = formatRupiah(inputNull);
    const hasilUndefined = formatRupiah(inputUndefined);
    const hasilNaN = formatRupiah(inputNaN);

    // Assert
    expect(hasilNull).toMatch(/^Rp\s?0$/);
    expect(hasilUndefined).toMatch(/^Rp\s?0$/);
    expect(hasilNaN).toMatch(/^Rp\s?0$/);
  });

  it("mengembalikan Rp 0 untuk string non-numerik tanpa menghasilkan Rp NaN (input tidak valid)", () => {
    // Arrange
    const nilai = "seratus ribu";

    // Act
    const hasil = formatRupiah(nilai);

    // Assert
    expect(hasil).toMatch(/^Rp\s?0$/);
    expect(hasil).not.toContain("NaN");
  });
});

describe("validasiFormServis", () => {
  it("meloloskan data valid dan menormalkan spasi serta plat nomor menjadi huruf kapital (happy path)", () => {
    // Arrange
    const input = {
      kendaraan: "  Honda Vario 160  ",
      platNomor: "  d 2341 abc ",
      jenisMotor: "Konvensional",
      bengkel: "Bengkel Sentosa Motor",
      layanan: "  Ganti Oli Mesin ",
      biaya: "85000",
      tanggal: "2026-10-24",
    };

    // Act
    const hasil = validasiFormServis(input);

    // Assert
    expect(hasil.valid).toBe(true);
    expect(hasil.error).toBe("");
    expect(hasil.dataBersih).toEqual({
      kendaraan: "Honda Vario 160",
      platNomor: "D 2341 ABC",
      jenisMotor: "Konvensional",
      bengkel: "Bengkel Sentosa Motor",
      layanan: "Ganti Oli Mesin",
      biaya: 85000,
      tanggal: "2026-10-24",
    });
  });

  it("menolak form jika ada field wajib yang kosong atau hanya berisi spasi (edge case)", () => {
    // Arrange
    const input = {
      kendaraan: "   ",
      platNomor: "D 1234 XYZ",
      layanan: "Servis CVT",
      biaya: "100000",
      tanggal: "2026-10-24",
    };

    // Act
    const hasil = validasiFormServis(input);

    // Assert
    expect(hasil.valid).toBe(false);
    expect(hasil.error).toContain("Mohon lengkapi");
    expect(hasil.dataBersih).toBeNull();
  });

  it("menolak biaya negatif atau non-numerik (input tidak valid)", () => {
    // Arrange
    const inputNegatif = {
      kendaraan: "Alva Cervo",
      platNomor: "B 3108 ELE",
      layanan: "Kalibrasi BMS",
      biaya: "-50000",
      tanggal: "2026-10-27",
    };

    // Act
    const hasil = validasiFormServis(inputNegatif);

    // Assert
    expect(hasil.valid).toBe(false);
    expect(hasil.error).toContain("Estimasi biaya");
    expect(hasil.dataBersih).toBeNull();
  });

  it("menolak payload null atau bukan objek tanpa melempar error (input tidak valid)", () => {
    // Arrange
    const input = null;

    // Act
    const hasil = validasiFormServis(input);

    // Assert
    expect(hasil.valid).toBe(false);
    expect(hasil.dataBersih).toBeNull();
  });
});

describe("filterDaftarServis", () => {
  const sampelData = [
    {
      id: "SRV-101",
      kendaraan: "Honda Vario 160",
      platNomor: "D 2341 ABC",
      jenisMotor: "Konvensional",
      bengkel: "Bengkel Sentosa Motor",
      layanan: "Ganti Oli Mesin",
      status: "Selesai",
    },
    {
      id: "SRV-102",
      kendaraan: "Gesits Raya G",
      platNomor: "B 5412 EV",
      jenisMotor: "Listrik",
      bengkel: "EV Care Hub Bandung",
      layanan: "Pemeriksaan BMS",
      status: "Dijadwalkan",
    },
    {
      id: "SRV-103",
      kendaraan: "Alva Cervo",
      platNomor: "B 3108 ELE",
      jenisMotor: "Listrik",
      bengkel: "Electra Service Point",
      layanan: "Pengecekan Motor Hub",
      status: "Dijadwalkan",
    },
  ];

  it("memfilter data berdasarkan kategori jenis motor dan kata kunci pencarian secara case-insensitive (happy path)", () => {
    // Arrange
    const kategori = "Listrik";
    const kataKunci = "gesits";

    // Act
    const hasil = filterDaftarServis(sampelData, kategori, kataKunci);

    // Assert
    expect(hasil).toHaveLength(1);
    expect(hasil[0].id).toBe("SRV-102");
  });

  it("mengembalikan seluruh item ketika filter adalah Semua dan kata kunci hanya spasi (edge case)", () => {
    // Arrange
    const kategori = "Semua";
    const kataKunci = "   ";

    // Act
    const hasil = filterDaftarServis(sampelData, kategori, kataKunci);

    // Assert
    expect(hasil).toHaveLength(3);
    expect(hasil).not.toBe(sampelData);
  });

  it("mengembalikan array kosong jika input daftarServis bukan array (input tidak valid)", () => {
    // Arrange
    const daftarTidakValid = null;

    // Act
    const hasil = filterDaftarServis(daftarTidakValid, "Listrik", "alva");

    // Assert
    expect(hasil).toEqual([]);
  });

  it("tetap aman saat item memiliki properti yang hilang atau tidak cocok (edge case)", () => {
    // Arrange
    const dataParsial = [{ id: "SRV-999", jenisMotor: "Listrik" }];

    // Act
    const hasil = filterDaftarServis(dataParsial, "Listrik", "vario");

    // Assert
    expect(hasil).toEqual([]);
  });
});

describe("formDariDraf", () => {
  const lengkap = {
    kendaraan: "Honda Vario",
    platNomor: "B 1234 XYZ",
    jenisMotor: "Konvensional",
    bengkel: "Ahass Prima Motor",
    layanan: "Ganti oli",
    biaya: 85000,
    tanggal: "2026-12-22",
  };
  it("mengisi semua kolom dari draf lengkap", () => {
    expect(formDariDraf(lengkap)).toEqual({ ...lengkap, biaya: "85000" });
  });
  it("mengosongkan data yang tidak disebutkan pada draf berikutnya", () => {
    const form = formDariDraf(lengkap);
    Object.assign(
      form,
      formDariDraf({
        kendaraan: "Alva One",
        jenisMotor: "Listrik",
        layanan: "Cek baterai",
        platNomor: null,
        bengkel: null,
        tanggal: null,
      }),
    );
    expect(form).toEqual({
      kendaraan: "Alva One",
      jenisMotor: "Listrik",
      layanan: "Cek baterai",
      platNomor: "",
      bengkel: "",
      biaya: "",
      tanggal: "",
    });
  });
  it("meminta pilihan pengguna jika jenis motor hanya nilai cadangan", () => {
    expect(formDariDraf(lengkap, ["jenisMotor"]).jenisMotor).toBe("");
  });
  it.each(["bengkel", "jenisMotor"])(
    "tidak menyimpan %s bawaan saat kosong",
    (k) => {
      expect(validasiFormServis({ ...lengkap, [k]: "" }).valid).toBe(false);
    },
  );
});
