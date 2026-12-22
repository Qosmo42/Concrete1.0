import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { Plus, RefreshCw, X, Trash2 } from "lucide-react";
import Landing from "./components/Landing";
import Header from "./components/Header";
import AuthPanel from "./components/AuthPanel";
import {
  getStoredUser,
  getAuthToken,
  clearAuthSession,
  createServisBackend,
  deleteServisBackend,
  fetchServisBackend,
  updateServisBackend,
} from "./services/api";
import "./App.css";

const RingkasanStatistik = lazy(
  () => import("./components/RingkasanStatistik"),
);
const FormTambahServis = lazy(() => import("./components/FormTambahServis"));
const DaftarServis = lazy(() => import("./components/DaftarServis"));
const ReferensiMotor = lazy(() => import("./components/ReferensiMotor"));

function Modal({ label, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modalBody">
        <button className="close plain" onClick={close} aria-label="Tutup">
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  );
}

export default function App() {
  const [user, setUser] = useState(() =>
    getAuthToken() ? getStoredUser() : null,
  );
  const [auth, setAuth] = useState(null);
  const [page, setPage] = useState("jadwal");
  const [text, setText] = useState("");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState(null);
  const [notice, setNotice] = useState("");

  const [editing, setEditing] = useState(false);
  function go(next) {
    setPage(next);
    if (next === "baru") setEditing(true);
    window.scrollTo(0, 0);
  }
  function logout(msg) {
    clearAuthSession();
    setUser(null);
    setItems([]);
    setEditing(false);
    setRemove(null);
    setText("");
    setLoading(true);
    setFailed(false);
    go("jadwal");
    setNotice(msg);
    history.replaceState(null, "", location.pathname);
  }
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchServisBackend()
      .then((rows) => {
        if (active) {
          setItems(rows);
          setFailed(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) logout("Sesi berakhir. Silakan masuk lagi.");
        else setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, reload]);
  function refresh() {
    setLoading(true);
    setReload((n) => n + 1);
  }
  async function change(action) {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      return true;
    } catch (err) {
      if (err.status === 401) logout("Sesi berakhir. Silakan masuk lagi.");
      else
        setNotice(
          err.message === "Failed to fetch"
            ? "Koneksi terputus. Coba lagi."
            : err.message,
        );
      return false;
    } finally {
      setBusy(false);
      setRemove(null);
    }
  }
  function add(data) {
    return change(async () => {
      const row = await createServisBackend(data);
      setItems((prev) => [row, ...prev]);
      setText("");
      setEditing(false);
      if (failed) refresh();
      go("jadwal");
      setNotice("Jadwal servis berhasil disimpan.");
    });
  }
  function toggle(id) {
    const row = items.find((item) => item.id === id);
    change(async () => {
      const result = await updateServisBackend(id, {
        status: row.status === "Selesai" ? "Dijadwalkan" : "Selesai",
      });
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, status: result.status } : item,
        ),
      );
      setNotice(row.kendaraan + " • " + result.status);
    });
  }
  function confirmDelete() {
    change(async () => {
      await deleteServisBackend(remove.id);
      setItems((prev) => prev.filter((item) => item.id !== remove.id));
      setNotice("Jadwal dihapus.");
    });
  }
  function openAuth(mode, manual = false) {
    setAuth({ mode, manual });
  }
  function login(data) {
    const next = auth.manual || text.trim() ? "baru" : "jadwal";
    setUser(data.user);
    setAuth(null);
    go(next);
    history.replaceState(null, "", location.pathname);
  }
  return (
    <div id="beranda">
      <Header
        key={user?.id || "guest"}
        user={user}
        page={user ? page : "beranda"}
        go={go}
        openAuth={openAuth}
        onLogout={() => logout("Kamu sudah keluar.")}
      />
      {!user ? (
        <Landing text={text} setText={setText} openAuth={openAuth} />
      ) : (
        <main className="desk wrap">
          <Suspense fallback={<p role="status">Memuat halaman…</p>}>
            {page === "jadwal" && (
              <>
                <div className="deskTitle">
                  <div>
                    <div className="overline">Bengkelin</div>
                    <h1>Jadwal servis</h1>
                  </div>
                  <div className="actions">
                    <button
                      onClick={refresh}
                      disabled={loading || busy}
                      aria-label="Muat ulang jadwal"
                    >
                      <RefreshCw size={17} />
                    </button>
                    <button className="primary" onClick={() => go("baru")}>
                      <Plus size={17} />
                      Tambah servis
                    </button>
                  </div>
                </div>
                {loading ? (
                  <p role="status">Memuat jadwal…</p>
                ) : failed ? (
                  <div className="empty-state" role="alert">
                    Jadwal belum bisa dimuat.{" "}
                    <button onClick={refresh}>Coba lagi</button>
                  </div>
                ) : (
                  <>
                    <RingkasanStatistik daftarServis={items} />
                    <fieldset disabled={busy}>
                      <DaftarServis
                        daftarServis={items}
                        onToggleStatus={toggle}
                        onHapusServis={(id) =>
                          setRemove(items.find((item) => item.id === id))
                        }
                        onCreate={() => go("baru")}
                      />
                    </fieldset>
                  </>
                )}
              </>
            )}
            {editing && (
              <div hidden={page !== "baru"}>
                <FormTambahServis
                  initialText={text}
                  onTambahServis={add}
                  busy={busy || loading}
                  onExpired={() => logout("Sesi berakhir. Silakan masuk lagi.")}
                />
              </div>
            )}
            {page === "motor" && <ReferensiMotor />}
          </Suspense>
        </main>
      )}
      {auth && (
        <Modal label="Akun Bengkelin" close={() => setAuth(null)}>
          <AuthPanel
            initialMode={auth.mode}
            hasDraft={!!text.trim()}
            onLoginSuccess={login}
          />
        </Modal>
      )}
      {remove && (
        <Modal label="Hapus jadwal" close={() => setRemove(null)}>
          <h2>Hapus jadwal?</h2>
          <p>
            Servis {remove.kendaraan} ({remove.platNomor}) akan dihapus dari
            antrean bersama. Tindakan ini tidak bisa dibatalkan.
          </p>
          <div className="actions">
            <button onClick={() => setRemove(null)}>Batal</button>
            <button className="primary" disabled={busy} onClick={confirmDelete}>
              <Trash2 size={16} />
              Hapus jadwal
            </button>
          </div>
        </Modal>
      )}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      <footer className="wrap">
        <span>Bengkelin © 2026</span>
        <span>Thoriq Abdurrohman Taqy · 103022430006</span>
      </footer>
    </div>
  );
}
