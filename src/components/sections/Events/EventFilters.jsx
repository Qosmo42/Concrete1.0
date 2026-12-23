import { cn } from '../../../utils/cn';

export function EventFilters({ categories, activeCategory, onSelect }) {
  return (
    <div
      className="mb-10 flex flex-wrap items-center justify-center gap-2"
      role="tablist"
      aria-label="Filter events by category"
    >
      {categories.map((category) => {
        const isActive = category === activeCategory;
        return (
          <button
            key={category}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(category)}
            className={cn(
              'rounded-full border px-4 py-2 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              isActive
                ? 'border-accent bg-accent text-bg shadow-glow'
                : 'border-border bg-surface text-text-muted hover:border-accent/40 hover:text-text'
            )}
          >
            {category}
          </button>
        );
      })}
    </div>
  );
}
