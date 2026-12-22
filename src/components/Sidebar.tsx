import {
  BarChart3,
  BotMessageSquare,
  Briefcase,
  CalendarDays,
  Clapperboard,
  FilePenLine,
  Film,
  FolderKanban,
  HardDrive,
  Headphones,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Lightbulb,
  SearchCheck,
  Settings,
  Tags,
  X,
} from 'lucide-react';
import { NAV_ITEMS, type ModuleId } from '../types/studio';

interface SidebarProps {
  activeModule: ModuleId;
  onSelect: (id: ModuleId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  draftCount: number;
}

const ICONS: Record<ModuleId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  'ai-manager': BotMessageSquare,
  'production-engine': Layers,
  'riset-tren': SearchCheck,
  'ide-konten': Lightbulb,
  'script-writer': FilePenLine,
  'image-studio': ImageIcon,
  'video-studio': Clapperboard,
  'audio-studio': Headphones,
  'media-studio': Film,
  'seo-metadata': Tags,
  kalender: CalendarDays,
  produksi: FolderKanban,
  clients: Briefcase,
  assets: HardDrive,
  analytics: BarChart3,
  pengaturan: Settings,
};

const GROUPS: Array<'Utama' | 'Riset & Konten' | 'Studio Prompt' | 'Operasional'> = [
  'Utama',
  'Riset & Konten',
  'Studio Prompt',
  'Operasional',
];

export function Sidebar({
  activeModule,
  onSelect,
  mobileOpen,
  onCloseMobile,
  draftCount,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-[#0B162C] text-slate-100">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-5">
        <button
          type="button"
          onClick={() => {
            onSelect('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
            AC
          </span>
          <span className="font-display text-base font-semibold tracking-tight text-white">
            AI Creator Studio
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Tutup menu navigasi"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav
        className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4"
        aria-label="Menu utama AI Creator Studio"
      >
        <div className="space-y-5">
          {GROUPS.map((group) => {
            const items = NAV_ITEMS.filter((item) => item.group === group);
            return (
              <div key={group}>
                <p className="mb-1.5 px-3 text-[11px] font-medium tracking-wide text-slate-400">
                  {group}
                </p>
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = ICONS[item.id];
                    const isActive = activeModule === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelect(item.id);
                            onCloseMobile();
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                            isActive
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-300 hover:bg-white/8 hover:text-white'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.id === 'produksi' && draftCount > 0 && (
                            <span
                              className={`font-mono text-xs tabular-nums ${
                                isActive ? 'text-blue-100' : 'text-slate-400'
                              }`}
                            >
                              {draftCount}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </nav>

      <div className="shrink-0 border-t border-white/10 px-5 py-3.5 text-xs text-slate-400">
        Cloudflare D1 · Aset Google Drive
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{navContent}</aside>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-72 max-w-[85vw]">{navContent}</aside>
        </div>
      )}
    </>
  );
}
