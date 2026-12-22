import {
  Sparkles,
  ArrowRight,
  CalendarDays,
  Wrench,
  Gauge,
  ChevronDown,
  ClipboardList,
  Layers,
  Cpu,
} from "lucide-react";
import { useState } from "react";

const examples = [
  [
    Wrench,
    "Ganti oli",
    "Honda Vario 125 plat B 1234 XYZ mau ganti oli besok di Ahass Prima Motor, biaya Rp85.000.",
  ],
  [
    Gauge,
    "Servis rutin",
    "Yamaha NMAX plat D 4321 AB perlu servis rutin dan cek busi hari Sabtu di Mitra Motor Jaya.",
  ],
  [
    CalendarDays,
    "Cek rem",
    "Honda Beat plat B 2810 CD, rem depan berdecit. Mau cek rem besok di Bengkel Sentosa Motor.",
  ],
];

function Circuit({ right }) {
  return (
    <svg
      aria-hidden="true"
      className={"wires " + (right ? "right" : "")}
      viewBox="0 0 400 300"
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        <linearGradient id={right ? "r" : "l"}>
          <stop stopColor="#ff0066" stopOpacity="0" />
          <stop offset=".6" stopColor="#bc154d" />
          <stop offset="1" stopColor="#ff2975" />
        </linearGradient>
      </defs>
      <g stroke="#30232b">
        <path d="M0 18H120L175 73H245L322 150M0 282H120L175 227H245L322 150M0 50H126L226 150M0 250H126L226 150M0 128H100L122 150M0 172H100L122 150" />
        <path
          strokeDasharray="3 6"
          d="M0 32H200L273 105H325M0 268H200L273 195H325"
        />
      </g>
      <path
        stroke={"url(#" + (right ? "r" : "l") + ")"}
        d="M0 87H198L261 150H400M0 213H198L261 150M0 150H261"
      />
      <g className="nodes" fill="#ff2170">
        <circle cx="261" cy="150" r="4" />
        <circle cx="198" cy="87" r="2" />
        <circle cx="198" cy="213" r="2" />
        <circle cx="122" cy="150" r="2" />
      </g>
      <path
        stroke="white"
        strokeWidth="2"
        d="M254 150h14M261 143v14M337 150h16M166 87h10M180 213h10"
      />
    </svg>
  );
}

const steps = [
  [
    Cpu,
    "Ceritakan keluhan",
    "Tulis model, nomor polisi, dan keluhan motor. AI akan menyusun draf servis untukmu.",
  ],
  [
    ClipboardList,
    "Periksa detail",
    "Cek layanan dan estimasi biaya, lalu pilih bengkel dan tanggal yang sesuai.",
  ],
  [
    Layers,
    "Pantau jadwal",
    "Simpan jadwal, cari kendaraan, dan tandai servis yang sudah selesai.",
  ],
];
function Diagram({ Icon }) {
  return (
    <div className="diagram" aria-hidden="true">
      <i />
      <i />
      <i />
      <div>
        <Icon size={43} strokeWidth={1.45} />
      </div>
    </div>
  );
}
export default function Landing({ text, setText, openAuth }) {
  const [error, setError] = useState("");
  return (
    <main>
      <section className="hero">
        <div className="frame wrap">
          <i className="star" />
          <i className="star" />
          <i className="star" />
          <i className="star" />
          <a className="eyebrow" href="#cara">
            <Sparkles size={14} /> Asisten servis AI <ArrowRight size={14} />
          </a>
          <h1>
            Servis motor,
            <br />
            <span>semudah bercerita</span>
            <b>.</b>
          </h1>
          <p>
            Tulis keluhan motormu. Bengkelin bantu susun jadwal servis dengan
            AI.
          </p>
          <div className="console">
            <Circuit />
            <Circuit right />
            <form
              className="prompt"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim().length < 10) {
                  setError(
                    "Tulis minimal 10 karakter atau pilih salah satu contoh.",
                  );
                  return;
                }
                openAuth("login");
              }}
            >
              <div className="entry">
                <Sparkles size={20} />
                <textarea
                  aria-label="Keluhan motor"
                  value={text}
                  maxLength={500}
                  onChange={(e) => {
                    setText(e.target.value);
                    setError("");
                  }}
                  placeholder="Ceritakan keluhan motormu di sini..."
                />
              </div>
              <div className="promptFoot">
                <div className="examples">
                  {examples.map(([Icon, label, val]) => (
                    <button
                      type="button"
                      key={label}
                      onClick={() => {
                        setText(val);
                        setError("");
                      }}
                    >
                      <Icon size={14} />
                      {label}
                    </button>
                  ))}
                </div>
                <button className="primary">
                  Lanjut dengan AI <ArrowRight size={17} />
                </button>
              </div>
            </form>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            <button
              className="manual plain"
              onClick={() => openAuth("login", true)}
            >
              Isi formulir manual <ArrowRight size={14} />
            </button>
          )}
          <a className="down" href="#fitur" aria-label="Lihat fitur">
            <ChevronDown size={16} />
          </a>
        </div>
      </section>
      <section className="features wrap" id="fitur">
        <div className="overline">Fitur Bengkelin</div>
        <h2>Satu tempat untuk semua servis.</h2>
        <div className="featureGrid">
          {steps.map(([Icon, , desc], i) => (
            <article key={desc}>
              <Diagram Icon={Icon} />
              <h3>{["Draf otomatis", "Rencana servis", "Riwayat motor"][i]}</h3>
              <p>{desc}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="how wrap" id="cara">
        <h2>Cara kerja</h2>
        {steps.map(([, title], i) => (
          <details key={title}>
            <summary>
              <span>0{i + 1}</span>
              {title}
              <ChevronDown size={18} />
            </summary>
            <p>
              {
                [
                  "Pilih contoh atau tulis keluhan sendiri. Masuk atau daftar untuk melanjutkan. Di halaman Tambah servis, pilih Isi form dengan AI. Kamu juga bisa mengisi formulir sendiri.",
                  "AI hanya membuat draf. Perbaiki informasi yang belum tepat. Klik Simpan jadwal setelah memeriksa semua kolom. Jadwal dapat dilihat semua pengguna bengkel.",
                  "Buka Jadwal servis dan cari nama motor atau nomor polisi. Pilih Selesaikan setelah servis selesai. Gunakan filter Selesai untuk melihat riwayat.",
                ][i]
              }
            </p>
          </details>
        ))}
      </section>
    </main>
  );
}
