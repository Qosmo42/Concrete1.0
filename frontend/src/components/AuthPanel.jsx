import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import {
  loginUser,
  registerUser,
  testUnauthorizedServis,
} from "../services/api";

/**
 * Komponen Autentikasi (Login & Daftar) untuk Bengkelin.
 * Menggunakan JWT Bearer Auth dan menampilkan umpan balik status HTTP (401/429).
 */
export default function AuthPanel({ onLoginSuccess, initialMode, hasDraft }) {
  const [mode, setMode] = useState(initialMode);
  const [visible, setVisible] = useState(false); // 'login' | 'register'
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [hasilUji401, setHasilUji401] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setLoading(true);

    try {
      if (mode === "register") {
        await registerUser({ nama, email, password });
        setInfoMsg("Registrasi berhasil! Silakan masuk dengan akunmu.");
        setMode("login");
        setPassword("");
        setVisible(false);
      } else {
        const data = await loginUser({ email, password });
        onLoginSuccess(data);
      }
    } catch (err) {
      setErrorMsg(
        err.message === "Failed to fetch"
          ? "Server belum terhubung. Coba lagi."
          : err.message,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUjiTanpaToken = async () => {
    setHasilUji401(null);
    try {
      const res = await testUnauthorizedServis();
      setHasilUji401(res);
    } catch (err) {
      setHasilUji401({
        status: "Network Error",
        body: { message: err.message },
      });
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="auth-header">
          <h2>
            {mode === "login" ? "Masuk ke Bengkelin" : "Buat akun Bengkelin"}
          </h2>
          <p>
            {hasDraft
              ? "Keluhanmu tetap tersimpan di halaman ini."
              : mode === "login"
                ? "Masuk untuk mengelola jadwal servis."
                : "Buat akun untuk mulai mencatat servis."}
          </p>
        </div>

        <div className="auth-tabs" role="group" aria-label="Pilih akses">
          <button
            type="button"
            disabled={loading}
            aria-pressed={mode === "login"}
            className={`auth-tab ${mode === "login" ? "active" : ""}`}
            onClick={() => {
              setMode("login");
              setVisible(false);
              setErrorMsg("");
              setInfoMsg("");
            }}
          >
            Masuk
          </button>
          <button
            type="button"
            disabled={loading}
            aria-pressed={mode === "register"}
            className={`auth-tab ${mode === "register" ? "active" : ""}`}
            onClick={() => {
              setMode("register");
              setVisible(false);
              setErrorMsg("");
              setInfoMsg("");
            }}
          >
            Daftar
          </button>
        </div>

        {errorMsg && (
          <div role="status" className="auth-alert error">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div role="status" className="auth-alert success">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === "register" && (
            <div className="form-group">
              <label htmlFor="auth-nama">Nama Lengkap</label>
              <input
                id="auth-nama"
                autoComplete="name"
                type="text"
                placeholder="Contoh: Thoriq Abdurrohman"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                required
                minLength={2}
              />
            </div>
          )}

          <div className="form-group">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              autoComplete="email"
              type="email"
              placeholder="nama@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="auth-password">Kata sandi</label>
            <div className="password">
              <input
                id="auth-password"
                type={visible ? "text" : "password"}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                placeholder={
                  mode === "register"
                    ? "Minimal 6 karakter"
                    : "Masukkan kata sandi"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === "register" ? 6 : 1}
              />
              <button
                type="button"
                className="plain"
                aria-label={
                  visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
                }
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn-primary auth-submit"
            disabled={loading}
          >
            {loading
              ? "Memproses..."
              : mode === "login"
                ? "Masuk"
                : "Daftar Akun"}
          </button>
        </form>

        <details className="auth-security-test">
          <summary>Pengujian akses API</summary>
          <p className="auth-security-caption">
            Pengujian Keamanan (Tanpa Token):
          </p>
          <button
            type="button"
            className="btn-text-action"
            onClick={handleUjiTanpaToken}
          >
            Uji Akses GET /servis Tanpa Token (Cek 401 di Network)
          </button>
          {hasilUji401 && (
            <pre className="auth-test-result">
              {`HTTP Status: ${hasilUji401.status}\n${JSON.stringify(hasilUji401.body, null, 2)}`}
            </pre>
          )}
        </details>
      </div>
    </div>
  );
}
