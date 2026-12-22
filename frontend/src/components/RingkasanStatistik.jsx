import { CalendarDays, Fuel, Zap, Wallet } from "lucide-react";
import { useMemo } from "react";
import { formatRupiah } from "../utils/servisUtils";

/**
 * Komponen 2: RingkasanStatistik
 * Menghitung dan merangkum metrik kunci dari data servis dengan useMemo
 * untuk menghindari komputasi ulang saat parent melakukan render ulang.
 * @param {{ daftarServis: Array }} props
 */
export default function RingkasanStatistik({ daftarServis }) {
  const { totalServis, totalListrik, totalKonvensional, totalBiaya } =
    useMemo(() => {
      let listrik = 0;
      let konvensional = 0;
      let biaya = 0;

      for (const s of daftarServis) {
        if (s.jenisMotor === "Listrik") listrik += 1;
        else if (s.jenisMotor === "Konvensional") konvensional += 1;
        biaya += Number(s.biaya) || 0;
      }

      return {
        totalServis: daftarServis.length,
        totalListrik: listrik,
        totalKonvensional: konvensional,
        totalBiaya: biaya,
      };
    }, [daftarServis]);

  return (
    <section className="stats-section">
      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-label">
            <CalendarDays size={17} />
            Total Jadwal
          </span>
          <span className="stat-value">{totalServis}</span>
          <span className="stat-sub">Servis terdaftar</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            <Fuel size={17} />
            Motor Konvensional
          </span>
          <span className="stat-value">{totalKonvensional}</span>
          <span className="stat-sub">Bensin / Mesin</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            <Zap size={17} />
            Motor Listrik (EV)
          </span>
          <span className="stat-value">{totalListrik}</span>
          <span className="stat-sub">Baterai &amp; BMS</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">
            <Wallet size={17} />
            Total Estimasi Biaya
          </span>
          <span className="stat-value">{formatRupiah(totalBiaya)}</span>
          <span className="stat-sub">Akumulasi biaya servis</span>
        </div>
      </div>
    </section>
  );
}
