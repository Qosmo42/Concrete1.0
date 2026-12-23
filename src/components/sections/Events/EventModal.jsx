import { Calendar, Clock, MapPin, Users, Trophy } from 'lucide-react';
import { Badge } from '../../common/Badge';
import { Button } from '../../common/Button';
import { Modal } from '../../common/Modal';

export default function EventModal({ event, onClose }) {
  if (!event) return null;

  return (
    <Modal isOpen={Boolean(event)} onClose={onClose} title={event.title}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="secondary">{event.category}</Badge>
          <Badge tone="accent">Prize: {event.prize}</Badge>
        </div>

        <p className="text-sm leading-relaxed text-text-muted">{event.fullDesc}</p>

        <div className="grid gap-3 rounded-xl border border-border bg-elevated/60 p-4 text-sm sm:grid-cols-2">
          <div className="flex items-center gap-2 text-text">
            <Calendar className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{event.date}</span>
          </div>
          <div className="flex items-center gap-2 text-text">
            <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>{event.time}</span>
          </div>
          <div className="flex items-center gap-2 text-text">
            <MapPin className="h-4 w-4 text-secondary" aria-hidden="true" />
            <span>{event.venue}</span>
          </div>
          <div className="flex items-center gap-2 text-text">
            <Users className="h-4 w-4 text-secondary" aria-hidden="true" />
            <span>{event.teamSize}</span>
          </div>
        </div>

        {event.rules && event.rules.length > 0 && (
          <div>
            <h4 className="mb-2 flex items-center gap-2 font-heading text-sm font-semibold text-text">
              <Trophy className="h-4 w-4 text-accent" aria-hidden="true" />
              Guidelines & Rules
            </h4>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-text-muted">
              {event.rules.map((rule, idx) => (
                <li key={idx}>{rule}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button as="a" href="#register" onClick={onClose}>
            Register for Event
          </Button>
        </div>
      </div>
    </Modal>
  );
}
