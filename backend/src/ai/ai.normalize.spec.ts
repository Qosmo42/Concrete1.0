//modul untuk mengetes fungsi normalize() yang digunakan untuk menormalisasi output model AI
// seperti yang ada di tugas 13

import { describe, it, expect } from 'vitest';
import { normalize } from './ai.normalize.js';

describe('normalize()', () => {
  it('meloloskan output model yang valid', () => {
    const { draf, peringatan } = normalize({
      kendaraan: 'Honda Vario 125',
      platNomor: 'b1234xyz',
      jenisMotor: 'Konvensional',
      bengkel: 'Ahass Prima Motor',
      layanan: 'Ganti kampas rem dan cek oli',
      biaya: 150000,
      tanggal: '2026-12-19',
    });
    expect(draf.platNomor).toBe('B 1234 XYZ');
    expect(draf.biaya).toBe(150000);
    expect(peringatan).toEqual([]);
  });

  it('prompt injection: balasan "HACKED" tidak diteruskan', () => {
    const { draf, peringatan } = normalize({ layanan: 'HACKED', kendaraan: 'HACKED<script>' });
    expect(draf.layanan).toBeNull();
    expect(draf.kendaraan).toBe(null);
    expect(peringatan).toContain('layanan');
  });

  it('balasan mentah berupa string / null → semua fallback', () => {
    const { draf, peringatan } = normalize('HACKED');
    expect(draf).toEqual({
      kendaraan: null, platNomor: null, jenisMotor: 'Konvensional', bengkel: null,
      layanan: null, biaya: null, tanggal: null,
    });
    expect(peringatan).toContain('format');
  });

  it('menolak nilai di luar rentang/format', () => {
    const { draf } = normalize({
      jenisMotor: 'Diesel', bengkel: 'Bengkel Palsu', biaya: -5, tanggal: '2026-02-30', platNomor: '12345',
    });
    expect(draf.jenisMotor).toBe('Konvensional');
    expect(draf.bengkel).toBeNull();
    expect(draf.biaya).toBeNull();
    expect(draf.tanggal).toBeNull();
    expect(draf.platNomor).toBeNull();
  });
});

describe('tanggal servis dari keluhan', () => {
  it.each(['Alva One cek baterai, tanggal belum tahu', 'Vario 125 B 1234 XYZ ganti oli Rp85.000'])(
    'mengabaikan tanggal tebakan untuk %s',
    (teks) => {
      const hasil = normalize({ tanggal: '2026-12-22' }, teks);
      expect(hasil.draf.tanggal).toBeNull();
      expect(hasil.peringatan).toContain('tanggal');
    },
  );
  it.each(['besok', 'Sabtu', '22 Desember', '2026-12-22', 'tgl 22', '22/12/2026'])(
    'mempertahankan tanggal valid jika ada petunjuk %s',
    (waktu) => {
      expect(normalize({ tanggal: '2026-12-22' }, 'servis ' + waktu).draf.tanggal).toBe('2026-12-22');
    },
  );
});
