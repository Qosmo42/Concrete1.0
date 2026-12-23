import {useState} from 'react';
import {Menu, X} from 'lucide-react';
import type {AppView} from '../types/andaaz';

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  hasRecipe: boolean;
}

const NAV_ITEMS: Array<{id: AppView; label: string}> = [
  {id: 'landing', label: 'Overview'},
  {id: 'upload', label: 'Upload'},
  {id: 'recipe', label: 'Recipe'},
  {id: 'timeline', label: 'Timeline'},
];

export function Header({activeView, onNavigate, hasRecipe}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF6EF]/95 backdrop-blur-sm border-b border-[#E0D4C2] no-print">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element display wordmark */}
        <button
          type="button"
          onClick={() => handleSelect('landing')}
          className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#30251F] hover:text-[#A64B32] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Andaaz Se
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive =
              activeView === item.id || (activeView === 'processing' && item.id === 'upload');
            const isDisabled = !hasRecipe && (item.id === 'recipe' || item.id === 'timeline');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                disabled={isDisabled}
                aria-current={isActive ? 'page' : undefined}
                className={`text-sm font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isActive
                    ? 'text-[#A64B32] border-b border-[#A64B32]'
                    : 'text-[#5D4E44] hover:text-[#30251F] border-b border-transparent'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('upload')}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-[#FAF6EF] bg-[#A64B32] hover:bg-[#883B26] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Recipe
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-md text-[#30251F] hover:bg-[#F2ECE1] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile"
          className="md:hidden border-t border-[#E0D4C2] bg-[#FAF6EF] px-5 py-4 flex flex-col gap-1"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              activeView === item.id || (activeView === 'processing' && item.id === 'upload');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`text-left py-2.5 px-2 text-base font-medium rounded-md transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[#A64B32] bg-[#F2ECE1]'
                    : 'text-[#30251F] hover:bg-[#F2ECE1]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleSelect('upload')}
            className="mt-2 py-2.5 px-4 text-sm font-medium text-[#FAF6EF] bg-[#A64B32] hover:bg-[#883B26] rounded-md transition-colors cursor-pointer"
          >
            New Recipe
          </button>
        </nav>
      )}
    </header>
  );
}
