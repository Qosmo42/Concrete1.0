import { forwardRef } from 'react';
import { Search, X } from 'lucide-react';
import { useUIStore } from '../store/useUIStore';

export const SearchBar = forwardRef<HTMLInputElement>(function SearchBar(_props, ref) {
  const searchQuery = useUIStore((s) => s.searchQuery);
  const setSearchQuery = useUIStore((s) => s.setSearchQuery);

  return (
    <div className="relative flex-1 max-w-md min-w-0">
      <Search
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
      />
      <input
        ref={ref}
        type="search"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search music..."
        aria-label="Search library"
        className={`w-full h-9 pl-9 ${
          searchQuery ? 'pr-9' : 'pr-3 sm:pr-10'
        } rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-ring)] transition-colors`}
      />
      {searchQuery ? (
        <button
          type="button"
          onClick={() => setSearchQuery('')}
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded"
        >
          <X size={14} />
        </button>
      ) : (
        <kbd
          aria-hidden="true"
          className="hidden sm:inline-block pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-[var(--text-muted)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          /
        </kbd>
      )}
    </div>
  );
});
