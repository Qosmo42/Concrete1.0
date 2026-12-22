import { useState } from "react";
import type { EventView, Participant, SlotKey } from "../../../shared/contract.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { Disclosure } from "../../ui/Disclosure.tsx";
import { Badge } from "../../ui/Surface.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { findMe } from "./draft.ts";
import type { EventStore } from "./store.ts";
import { isolate } from "./verdict.ts";
import { ShortList } from "./Who.tsx";

type PeopleProps = { view: EventView; slots: SlotKey[]; store: EventStore };

export function People({ view, slots, store }: PeopleProps) {
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState<Participant | null>(null);
  const me = findMe(view);
  const { participants } = view;
  const isWaiting = ({ answers }: Participant) => !slots.some((slot) => answers[slot]);
  const waiting = participants.filter(isWaiting).length;
  const alone = participants.length === 1;

  return (
    <Disclosure
      id="people"
      summary={
        <>
          <strong>Who is in</strong>
          <span className="field-hint">
            {alone ? "1 person" : `${participants.length} people`}
            {waiting > 0 && (alone ? ", yet to answer" : `, ${waiting} yet to answer`)}
          </span>
        </>
      }
    >
      <ShortList
        className="rows people"
        items={participants}
        limit={10}
        noun="people"
        render={(person) => (
          <li key={person.id}>
            <div className="person">
              <Avatar seed={person.id} size={28} />
              <div>
                <p className="person-name">
                  <bdi>{person.name}</bdi> {person.isHost && <Badge>Host</Badge>}{" "}
                  {person === me && <Badge>You</Badge>}
                </p>
                {isWaiting(person) && <p className="field-hint">Has not answered yet</p>}
              </div>
            </div>
            {me?.isHost && person !== me && (
              <Button variant="quiet" onClick={() => setRemoving(person)}>
                Remove
                <span className="visually-hidden">
                  {" "}
                  <bdi>{person.name}</bdi>
                </span>
              </Button>
            )}
          </li>
        )}
      />
      {me && !me.isHost && (
        <div>
          <Button onClick={() => setLeaving(true)}>Leave event</Button>
        </div>
      )}
      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title="Leave this event?"
        verb="Leave event"
        action={async () => (me ? store.leave(me) : null)}
        focusAfter="event-title"
      >
        <p>Your name and answers are deleted. You can join again with the group link.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Remove ${isolate(removing?.name ?? "")}?`}
        verb={
          <span>
            Remove <bdi>{removing?.name}</bdi>
          </span>
        }
        action={async () => (removing ? store.remove(removing) : null)}
        focusAfter="people"
      >
        <p>Their answers are deleted. They can join again if they still have the group link.</p>
      </ConfirmDialog>
    </Disclosure>
  );
}
