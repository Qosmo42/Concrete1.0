import { cn } from '../../../utils/cn';

export function ScheduleTabs({ tabs, activeTabId, onSelect }) {
  return (
    <div
      className="mb-10 flex flex-wrap items-center justify-center gap-4 sm:gap-8"
      role="tablist"
      aria-label="Event schedule overview tabs"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(tab.id)}
            onMouseEnter={() => onSelect(tab.id)}
            className={cn(
              'relative px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:text-sm',
              isActive ? 'text-text' : 'text-text-muted hover:text-text'
            )}
          >
            {isActive && (
              <>
                <span className="absolute left-0 top-0 h-2.5 w-2.5 border-l-2 border-t-2 border-secondary" />
                <span className="absolute right-0 top-0 h-2.5 w-2.5 border-r-2 border-t-2 border-secondary" />
                <span className="absolute bottom-0 left-0 h-2.5 w-2.5 border-b-2 border-l-2 border-secondary" />
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 border-b-2 border-r-2 border-secondary" />
              </>
            )}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
