import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { PageId } from '../types';

interface HeaderProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  onOpenDataDrawer: () => void;
}

const NAV_ITEMS: { id: PageId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'diniyiat', label: 'Diniyiat Classes' },
  { id: 'qirat', label: 'Qirat & Manqabat' },
  { id: 'result', label: 'Result' },
  { id: 'form', label: 'Student Form' },
];

export function Header({ activePage, onNavigate, onOpenDataDrawer }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (page: PageId) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  return (
    <header className="no-print sticky top-0 z-40 bg-[#073121]/95 backdrop-blur-sm border-b border-[#F5F1E8]/15">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4 xl:gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#F5F1E8] hover:text-[#D5B16C] transition-colors whitespace-nowrap truncate max-w-[76vw] sm:max-w-none shrink-0 cursor-pointer text-left"
        >
          Fatmiyah Girl Scout (Open) Group (Regd.)
        </button>

        {/* Zone 2: 5 concise single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden xl:flex items-center gap-6 text-sm font-medium shrink-0"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive ? 'text-[#D5B16C]' : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
                }`}
              >
                {item.label}
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#D5B16C]"
                  />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenDataDrawer}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold tracking-wide text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Manage Data
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="xl:hidden inline-flex items-center justify-center w-10 h-10 text-[#F5F1E8] hover:text-[#D5B16C] rounded-md border border-[#F5F1E8]/20 transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation dropdown */}
      {mobileOpen ? (
        <div className="xl:hidden border-t border-[#F5F1E8]/15 bg-[#041E14]">
          <nav aria-label="Mobile navigation" className="px-5 py-3 flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0C3F2B] text-[#D5B16C]'
                      : 'text-[#D6DFD8] hover:bg-[#0C3F2B]/60 hover:text-[#F5F1E8]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <div className="pt-2 mt-1 border-t border-[#F5F1E8]/10">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenDataDrawer();
                }}
                className="w-full py-2.5 px-4 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
              >
                Manage Data
              </button>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
