import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  BookOpen,
  Code2,
  Compass,
  FolderKanban,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Send,
  Settings2,
  UploadCloud,
  X,
  type LucideIcon,
} from "lucide-react";
import { api, errorMessage, type Health } from "../lib/api";
import { cx } from "./ui";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  hint: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, hint: "Workspace overview" },
      { to: "/explorer", label: "API Explorer", icon: Compass, hint: "Browse discovered endpoints" },
      { to: "/builder", label: "Request Builder", icon: Send, hint: "Compose and send requests" },
      { to: "/collections", label: "Collections", icon: FolderKanban, hint: "Saved requests by project" },
    ],
  },
  {
    label: "Build",
    items: [
      { to: "/docs", label: "Documentation", icon: BookOpen, hint: "OpenAPI 3.1 & Markdown" },
      { to: "/codegen", label: "Code Generator", icon: Code2, hint: "JS, TS, Python, cURL" },
      { to: "/compare", label: "Comparison", icon: GitCompareArrows, hint: "Diff two responses" },
    ],
  },
  {
    label: "Data",
    items: [
      { to: "/imports", label: "Import Center", icon: UploadCloud, hint: "HAR, Postman, OpenAPI, cURL" },
      { to: "/settings", label: "Settings", icon: Settings2, hint: "Security & configuration" },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((group) => group.items);

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink-600/80 bg-gradient-to-br from-ink-800 to-ink-900 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]">
        <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden="true">
          <defs>
            <linearGradient id="brand-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#d5f791" />
              <stop offset="1" stopColor="#5eead4" />
            </linearGradient>
          </defs>
          <path d="M5 25 13.4 7h4.2L26 25h-5l-1.5-3.4h-8L10 25H5Zm7.8-7.4h4.4L15 12.6l-2.2 5Z" fill="url(#brand-grad)" />
          <circle cx="25.5" cy="6.5" r="2.6" fill="#c3f05f" />
        </svg>
      </div>
      {!compact ? (
        <div className="leading-none">
          <p className="text-[10px] font-semibold tracking-[0.28em] text-signal-400/90">MYRIAD</p>
          <p className="mt-1 text-[15px] font-bold tracking-[0.08em] text-mist-100">APIXTRACT</p>
        </div>
      ) : (
        <div className="leading-none">
          <p className="text-[10px] font-semibold tracking-[0.28em] text-signal-400/90">MYRIAD</p>
          <p className="mt-1 text-[14px] font-bold tracking-[0.08em] text-mist-100">APIXTRACT</p>
        </div>
      )}
    </div>
  );
}

function BackendStatus({ health, error }: { health: Health | null; error: string | null }) {
  const online = Boolean(health) && !error;
  return (
    <div className="rounded-xl border border-ink-750/80 bg-ink-925/70 px-3.5 py-3">
      <div className="flex items-center gap-2">
        <span className="relative flex h-2 w-2">
          {online ? <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" /> : null}
          <span className={cx("relative inline-flex h-2 w-2 rounded-full", online ? "bg-emerald-400" : "bg-rose-400")} />
        </span>
        <span className="text-[12px] font-medium text-mist-100">{online ? "Backend online" : "Backend offline"}</span>
      </div>
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-mist-500">
        {online && health
          ? `${health.name.split(" ")[0]} ${health.name.split(" ")[1] ?? ""} · v${health.version}`
          : (error ?? "Connecting to the API server…")}
      </p>
      {online ? (
        <p className="mt-1 text-[11px] text-mist-500">
          <a href="/api/docs" target="_blank" rel="noreferrer" className="link">
            API reference
          </a>
          <span className="mx-1.5 text-ink-600">/</span>
          <a href="/api/openapi.json" target="_blank" rel="noreferrer" className="link">
            OpenAPI
          </a>
        </p>
      ) : null}
    </div>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const location = useLocation();

  useEffect(() => {
    let active = true;
    const check = () => {
      api
        .health()
        .then((result) => {
          if (!active) return;
          setHealth(result);
          setHealthError(null);
        })
        .catch((error) => {
          if (!active) return;
          setHealthError(errorMessage(error));
        });
    };
    check();
    const timer = window.setInterval(check, 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const current = ALL_ITEMS.find((item) => (item.to === "/" ? location.pathname === "/" : location.pathname.startsWith(item.to)));

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <NavLink to="/" aria-label="APIXTRACT home">
          <BrandMark />
        </NavLink>
        <button type="button" className="icon-btn lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="scroll-thin flex-1 overflow-y-auto px-3 pt-2 pb-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="mb-5">
            <p className="eyebrow px-3 pb-2">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === "/"}
                    title={item.hint}
                    className={({ isActive }) =>
                      cx(
                        "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150",
                        isActive
                          ? "bg-gradient-to-r from-signal-400/14 to-transparent text-mist-100"
                          : "text-mist-400 hover:bg-ink-850 hover:text-mist-100",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={cx(
                            "absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-signal-400 transition-opacity",
                            isActive ? "opacity-100" : "opacity-0",
                          )}
                        />
                        <item.icon className={cx("h-[17px] w-[17px] shrink-0", isActive ? "text-signal-300" : "text-mist-500 group-hover:text-mist-300")} />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="space-y-3 border-t border-ink-800/80 p-4">
        <BackendStatus health={health} error={healthError} />
        <p className="px-1 text-[11px] leading-relaxed text-mist-500">
          Understand APIs. <span className="text-mist-400">Build Without Limits.</span>
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-ink-800/80 bg-ink-925/80 backdrop-blur-xl lg:block">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-ink-950/80 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] animate-slide-in border-r border-ink-750/80 bg-ink-925 shadow-pop">
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-[248px]">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-ink-800/80 bg-ink-950/85 px-4 backdrop-blur-xl lg:hidden">
          <button type="button" className="icon-btn" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-[13px] font-semibold tracking-wide text-mist-100">{current?.label ?? "APIXTRACT"}</span>
          <span className="h-8 w-8" />
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
