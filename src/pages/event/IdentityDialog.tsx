import { useEffect } from "react";
import { privateLink } from "../../lib/identity.ts";
import { Button } from "../../ui/Button.tsx";
import { CopyField } from "../../ui/CopyField.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { focusOn } from "./ConfirmDialog.tsx";
import type { Choice } from "./load.ts";
import type { EventStore } from "./store.ts";

type IdentityDialogProps = { eventId: string; choice: Choice | null; store: EventStore };

/** Asked when a private link is for someone other than the person this browser already knows. */
export function IdentityDialog({ eventId, choice, store }: IdentityDialogProps) {
  const open = choice !== null;
  // The dialog would start on its first control, the link. The safe answer should be first instead.
  useEffect(() => {
    if (open) focusOn("keep-identity");
  }, [open]);

  function handleClose() {
    // Does nothing after a switch, so this covers Escape as well as "Continue".
    store.keepIdentity();
    focusOn("event-title");
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="Who are you here?"
      actions={
        choice && (
          <>
            <Button id="keep-identity" variant="primary" onClick={store.keepIdentity}>
              {/* One flex item: the button puts a gap between several. */}
              <span>
                Continue as <bdi>{choice.me.name}</bdi>
              </span>
            </Button>
            <Button onClick={store.switchIdentity}>
              <span>
                Switch to <bdi>{choice.them.name}</bdi>
              </span>
            </Button>
          </>
        )
      }
    >
      {choice && (
        <>
          <p>
            You opened <bdi>{choice.them.name}</bdi>&apos;s private link, but this browser knows you
            as <bdi>{choice.me.name}</bdi>
            {choice.me.isHost && ", the host"}.
          </p>
          <p>
            If you switch, this browser forgets <bdi>{choice.me.name}</bdi>
            {choice.me.isHost && ", and only the host can manage the event"}. Copy this link first,
            or there is no way back.
          </p>
          <CopyField
            kind="private"
            label={`${choice.me.name}'s private link`}
            description="Only for you. Opens this event as you again."
            url={privateLink(eventId, choice.myToken)}
          />
        </>
      )}
    </Dialog>
  );
}
