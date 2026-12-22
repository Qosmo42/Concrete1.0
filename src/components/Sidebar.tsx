import {
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  RotateCcw,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { PageKey } from '../types';

interface SidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onResetDemo: () => void;
}

const NAV_ITEMS: { key: PageKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'anggota', label: 'Data Anggota', icon: Users },
  { key: 'absensi', label: 'Absensi Siswa', icon: ClipboardCheck },
  { key: 'pemasukan', label: 'Pemasukan', icon: ArrowDownLeft },
  { key: 'pengeluaran', label: 'Pengeluaran', icon: ArrowUpRight },
  { key: 'rekap-iuran', label: 'Rekap Iuran', icon: Wallet },
  { key: 'laporan', label: 'Laporan Keuangan', icon: FileText },
];

export function Sidebar({
  activePage,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  onResetDemo,
}: SidebarProps) {
  const handleSelect = (page: PageKey) => {
    onNavigate(page);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#0F2547] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2563EB] text-white">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Kaskuu
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Tutup menu navigasi"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Menu utama">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelect(item.key)}
              className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#1D3F73] text-white'
                  : 'text-sky-100/80 hover:bg-white/10 hover:text-white'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? 'text-sky-300' : 'text-sky-200/70'}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 px-4 py-4">
        <p className="px-2 pb-2 text-xs text-sky-200/70">
          Penyimpanan lokal aktif
        </p>
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onResetDemo();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-sky-100/80 transition-colors hover:bg-white/10 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">Reset Data Contoh</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-[#0A1931]/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 max-w-[82vw] shadow-xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
