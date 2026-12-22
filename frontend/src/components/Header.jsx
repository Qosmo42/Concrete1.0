import { ArrowUpRight, LogOut, Menu, X } from "lucide-react";
import { useState } from "react";

export default function Header({ user, onLogout, openAuth, page, go }) {
  const [menu, setMenu] = useState(false);
  const links = user
    ? [
        ["jadwal", "Jadwal servis"],
        ["baru", "Tambah servis"],
        ["motor", "Referensi motor"],
      ]
    : [
        ["beranda", "Beranda"],
        ["fitur", "Fitur"],
        ["cara", "Cara kerja"],
      ];
  return (
    <header
      onKeyDown={(e) => {
        if (e.key === "Escape") setMenu(false);
      }}
    >
      <div className="wrap bar">
        <a
          className="brand"
          href="#beranda"
          onClick={(e) => {
            setMenu(false);
            if (user) {
              e.preventDefault();
              go("jadwal");
            }
          }}
        >
          <img alt="" src="/favicon.svg" />
          Bengkelin
        </a>
        <nav className={menu ? "expanded" : ""}>
          {links.map(([id, label]) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={id === page ? "page" : undefined}
              onClick={(e) => {
                setMenu(false);
                if (user) {
                  e.preventDefault();
                  go(id);
                }
              }}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="actions">
          {user ? (
            <>
              <span className="username">{user.nama}</span>
              <button onClick={onLogout} title="Keluar" aria-label="Keluar">
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <>
              <button
                className="plain"
                onClick={() => {
                  setMenu(false);
                  openAuth("login");
                }}
              >
                Masuk
              </button>
              <button
                className="primary"
                onClick={() => {
                  setMenu(false);
                  openAuth("register");
                }}
              >
                Daftar <ArrowUpRight size={16} />
              </button>
            </>
          )}
          <button
            className="mobile plain"
            aria-label="Menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
