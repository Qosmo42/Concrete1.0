import { Calendar, Trophy } from 'lucide-react';
import { ikUrl } from '../../../config/images';
import { Badge } from '../../common/Badge';
import { Button } from '../../common/Button';
import { Card } from '../../common/Card';
import { ImageWithFallback } from '../../common/ImageWithFallback';

export function EventCard({ event, onSelect }) {
  return (
    <Card hover className="flex h-full flex-col overflow-hidden p-0">
      <ImageWithFallback
        src={ikUrl(event.image, { w: 600, h: 360, q: 80 })}
        alt={event.title}
        width={600}
        height={360}
        containerClassName="aspect-[16/10] w-full border-b border-border"
      />

      <div className="flex flex-1 flex-col p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Badge tone="secondary">{event.category}</Badge>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            {event.prize}
          </span>
        </div>

        <h3 className="font-heading text-lg font-bold text-text">{event.title}</h3>
        <p className="mt-2 flex-1 text-sm leading-relaxed text-text-muted">{event.shortDesc}</p>

        <div className="mt-5 flex items-center justify-between border-t border-border/70 pt-4">
          <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
            <Calendar className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            {event.date}
          </span>
          <Button variant="secondary" size="sm" onClick={() => onSelect(event)}>
            Details
          </Button>
        </div>
      </div>
    </Card>
  );
}
