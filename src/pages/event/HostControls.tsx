import { type SubmitEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type EventDetails, updateEventInput } from "../../../shared/contract.ts";
import type { ApiError } from "../../lib/api.ts";
import { Button } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { Notice } from "../../ui/Surface.tsx";
import { checkEvent, focusFirstError } from "../new/checkEvent.ts";
import { EventFields, type EventFieldsValue } from "../new/EventFields.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import type { EventStore } from "./store.ts";

type HostProps = { event: EventDetails; store: EventStore };

/** The host's way to change or delete the event. Choosing the date happens in the ranking. */
export function HostControls({ event, store }: HostProps) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <Button onClick={() => setEditing(true)}>Edit event</Button>
      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit event">
        <EditForm event={event} store={store} onClose={() => setEditing(false)} />
        <div className="dialog-footer">
          <Button
            variant="destructive"
            onClick={() => {
              setEditing(false);
              setDeleting(true);
            }}
          >
            Delete event
          </Button>
        </div>
      </Dialog>
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this event?"
        verb="Delete event"
        action={store.deleteEvent}
        focusAfter="event-title"
      >
        <p>The event and everyone's answers are deleted for good. This cannot be undone.</p>
      </ConfirmDialog>
    </>
  );
}

/** Mounted each time the dialog opens, so it always starts from what is saved. */
function EditForm({ event, store, onClose }: HostProps & { onClose: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState<EventFieldsValue>(() => ({
    title: event.title,
    description: event.description,
    location: event.location,
    duration: event.duration,
    dates: event.dates,
  }));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const problems = checkEvent(updateEventInput, value, event.granularity);
  const errors = { ...failure?.fields, ...(tried ? problems : {}) };

  async function submit(submitted: SubmitEvent<HTMLFormElement>) {
    submitted.preventDefault();
    if (busy) return;
    flushSync(() => {
      setTried(true);
      setFailure(null);
    });
    if (Object.keys(problems).length > 0) return focusFirstError(form.current);
    setBusy(true);
    const problem = await store.update(value);
    if (!problem) return onClose();
    flushSync(() => {
      setBusy(false);
      setFailure(problem);
    });
    focusFirstError(form.current);
  }

  return (
    <form ref={form} className="form-stack" noValidate onSubmit={(e) => void submit(e)}>
      <EventFields
        value={value}
        onChange={setValue}
        errors={errors}
        granularity={event.granularity}
      />
      <p className="field-hint">
        Removing a date hides its answers. Adding it back brings them back.
        {event.finalSlot && " Removing the final date reopens the event."}
      </p>
      <Notice tone="alert">{failure && `Not saved. ${failure.message}`}</Notice>
      <div className="dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" busy={busy}>
          Save event
        </Button>
      </div>
    </form>
  );
}
