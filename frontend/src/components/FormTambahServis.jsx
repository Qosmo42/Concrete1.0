import { useState } from "react";
import { formDariDraf, validasiFormServis } from "../utils/servisUtils";
import { parseServisAi } from "../services/api";

/**
 * Komponen 3: FormTambahServis (Controlled Component)
 * Mengelola input form secara terikat dengan state lokal, melakukan validasi,
 * lalu mengirimkan entitas baru ke parent component melalui props onTambahServis.
 * @param {{ onTambahServis: Function }} props
 */
export default function FormTambahServis({
  onTambahServis,
  initialText,
  busy,
  onExpired,
}) {
  const [form, setForm] = useState(() =>
    formDariDraf({ jenisMotor: "Konvensional" }),
  );
  function ubahKolom(nama, nilai) {
    setForm((sebelumnya) => ({ ...sebelumnya, [nama]: nilai }));
  }
  const [errorPesan, setErrorPesan] = useState("");

  // State fitur AI (Week 13): hasil AI hanya mengisi form sebagai DRAF
  const [teksAi, setTeksAi] = useState(initialText);
  const [loadingAi, setLoadingAi] = useState(false);
  const [errorAi, setErrorAi] = useState("");
  const [infoDrafAi, setInfoDrafAi] = useState(null);

  const LABEL_FIELD = {
    kendaraan: "Kendaraan",
    platNomor: "Plat Nomor",
    jenisMotor: "Jenis Motor",
    bengkel: "Bengkel",
    layanan: "Layanan",
    biaya: "Biaya",
    tanggal: "Tanggal",
    format: "Format balasan AI",
  };

  const handleIsiDenganAi = async () => {
    setErrorAi("");
    setErrorPesan("");
    setInfoDrafAi(null);
    if (teksAi.trim().length < 10) {
      setErrorAi("Tulis keluhan minimal 10 karakter.");
      return;
    }
    setLoadingAi(true);
    try {
      const { draf, peringatan } = await parseServisAi(teksAi.trim());
      const catatan = Array.isArray(peringatan) ? peringatan : [];
      const baru = formDariDraf(draf, catatan);
      setForm(baru);
      setInfoDrafAi({
        peringatan: [
          ...new Set([
            ...catatan,
            ...Object.keys(baru).filter((k) => !baru[k]),
          ]),
        ],
      });
    } catch (err) {
      if (err.status === 401) {
        onExpired();
        return;
      }
      setErrorAi(
        (err.message || "Gagal memproses teks dengan AI.") +
          " Isian formulir belum diperbarui.",
      );
    } finally {
      setLoadingAi(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const hasilValidasi = validasiFormServis(form);
    if (!hasilValidasi.valid) {
      setErrorPesan(hasilValidasi.error);
      return;
    }

    setErrorPesan("");
    await onTambahServis({
      ...hasilValidasi.dataBersih,
      status: "Dijadwalkan",
    });
  };

  return (
    <section className="form-section">
      <div className="section-header">
        <h2 className="section-title">Tambah servis</h2>
        <p className="section-desc">
          Gunakan AI atau isi sendiri. Jadwal yang disimpan terlihat oleh semua
          pengguna bengkel.
        </p>
      </div>

      <div className="ai-panel">
        <label htmlFor="input-teks-ai" className="form-label">
          Keluhan motor (opsional)
        </label>
        <textarea
          id="input-teks-ai"
          className="form-input ai-textarea"
          rows={3}
          disabled={loadingAi}
          maxLength={500}
          placeholder='Contoh: "Vario 125 plat B 1234 XYZ, rem bunyi dan oli rembes, mau servis Sabtu di Ahass Prima Motor"'
          value={teksAi}
          onChange={(e) => {
            setTeksAi(e.target.value);
            setInfoDrafAi(null);
            setErrorAi("");
          }}
        />
        <small>Draf baru akan mengganti seluruh isian formulir.</small>
        <div className="ai-panel-footer">
          <small>{teksAi.length}/500</small>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleIsiDenganAi}
            disabled={loadingAi || busy}
          >
            {loadingAi ? "Memproses..." : "Isi form dengan AI"}
          </button>
        </div>
        {errorAi && (
          <div className="alert-error" role="alert">
            <span>{errorAi}</span>
          </div>
        )}
        {infoDrafAi && (
          <div className="ai-draf-info" role="status">
            <strong>Draf AI siap diperiksa.</strong> Pastikan data sudah benar
            sebelum memilih <em>Simpan jadwal</em>.
            {infoDrafAi.peringatan.length > 0 && (
              <div>
                Periksa kembali:{" "}
                {infoDrafAi.peringatan
                  .map((f) => LABEL_FIELD[f] || f)
                  .join(", ")}
              </div>
            )}
          </div>
        )}
      </div>

      {errorPesan && (
        <div className="alert-error" role="alert">
          <span>{errorPesan}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <fieldset disabled={busy || loadingAi} className="form-grid">
          <div className="form-group">
            <label htmlFor="input-kendaraan" className="form-label">
              Nama Kendaraan / Model
            </label>
            <input
              required
              id="input-kendaraan"
              minLength={3}
              type="text"
              className="form-input"
              placeholder="Contoh: Honda Vario 160, Alva One"
              value={form.kendaraan}
              onChange={(e) => ubahKolom("kendaraan", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="input-plat" className="form-label">
              Nomor Polisi / Plat
            </label>
            <input
              required
              id="input-plat"
              type="text"
              className="form-input"
              placeholder="Contoh: D 1234 XYZ"
              value={form.platNomor}
              onChange={(e) => ubahKolom("platNomor", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="select-jenis" className="form-label">
              Jenis Motor
            </label>
            <select
              required
              id="select-jenis"
              className="form-select"
              value={form.jenisMotor}
              onChange={(e) => ubahKolom("jenisMotor", e.target.value)}
            >
              <option value="" disabled>
                Pilih jenis motor
              </option>
              <option value="Konvensional">Konvensional (Mesin Bensin)</option>
              <option value="Listrik">Listrik (Electric Vehicle / EV)</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="select-bengkel" className="form-label">
              Bengkel Mitra
            </label>
            <select
              required
              id="select-bengkel"
              className="form-select"
              value={form.bengkel}
              onChange={(e) => ubahKolom("bengkel", e.target.value)}
            >
              <option value="" disabled>
                Pilih bengkel
              </option>
              <option value="Bengkel Sentosa Motor">
                Bengkel Sentosa Motor
              </option>
              <option value="Ahass Prima Motor">Ahass Prima Motor</option>
              <option value="EV Care Hub Bandung">EV Care Hub Bandung</option>
              <option value="Electra Service Point">
                Electra Service Point
              </option>
              <option value="Mitra Motor Jaya">Mitra Motor Jaya</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="input-layanan" className="form-label">
              Jenis Layanan Servis
            </label>
            <input
              required
              id="input-layanan"
              type="text"
              className="form-input"
              placeholder="Contoh: Ganti Oli Mesin, Kalibrasi BMS"
              value={form.layanan}
              onChange={(e) => ubahKolom("layanan", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="input-biaya" className="form-label">
              Estimasi biaya (min. Rp10.000)
            </label>
            <input
              required
              id="input-biaya"
              type="number"
              min="10000"
              step="1"
              className="form-input"
              placeholder="Contoh: 100000"
              value={form.biaya}
              onChange={(e) => ubahKolom("biaya", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="input-tanggal" className="form-label">
              Tanggal servis
            </label>
            <input
              required
              id="input-tanggal"
              type="date"
              className="form-input"
              value={form.tanggal}
              onChange={(e) => ubahKolom("tanggal", e.target.value)}
            />
          </div>

          <div className="form-group form-actions">
            <button type="submit" className="btn-primary">
              {busy ? "Mohon tunggu…" : "Simpan jadwal"}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
