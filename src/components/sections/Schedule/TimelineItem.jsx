import { Clock, MapPin } from 'lucide-react';
import { Badge } from '../../common/Badge';

export function TimelineItem({ item }) {
  return (
    <div className="relative pl-8 pb-8 last:pb-0">
      {/* Vertical line */}
      <span
        className="absolute left-[7px] top-2 h-full w-px bg-border last:hidden"
        aria-hidden="true"
      />
      {/* Dot */}
      <span
        className="absolute left-0 top-2 h-3.5 w-3.5 rounded-full border-2 border-accent bg-bg"
        aria-hidden="true"
      />

      <div className="flex flex-col justify-between gap-3 rounded-card border border-border bg-surface/90 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {item.time}
            </span>
            <Badge tone="neutral">{item.track}</Badge>
          </div>
          <h3 className="font-heading text-base font-semibold text-text sm:text-lg">
            {item.title}
          </h3>
        </div>

        <div className="inline-flex shrink-0 items-center gap-1.5 text-xs text-text-muted sm:text-sm">
          <MapPin className="h-4 w-4 text-secondary" aria-hidden="true" />
          {item.venue}
        </div>
      </div>
    </div>
  );
}
