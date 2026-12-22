import type { EventView } from "../../../shared/contract.ts";
import { durationLabel } from "../../lib/dates.ts";

export function Details({ view }: { view: EventView }) {
  const { event, participants } = view;
  const host = participants.find((person) => person.isHost);
  return (
    <header className="event-details">
      <h1 tabIndex={-1} id="event-title">
        {event.title}
      </h1>
      <ul className="event-facts">
        {host && (
          <li>
            Planned by <bdi>{host.name}</bdi>
          </li>
        )}
        {event.location && <li>{event.location}</li>}
        {event.duration && <li>{durationLabel(event.duration)}</li>}
      </ul>
      {event.description && <p className="event-description">{event.description}</p>}
    </header>
  );
}
