import { type ReactNode, useRef, useState } from "react";
import type { ApiError } from "../../lib/api.ts";
import { Button } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { Notice } from "../../ui/Surface.tsx";

type ConfirmDialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** The button that does it, in the same words as the button that opened this. */
  verb: ReactNode;
  action: () => Promise<ApiError | null>;
  /** Where focus goes afterwards, as the button that opened this has usually gone. */
  focusAfter: string;
  children: ReactNode;
};

export const focusOn = (id: string) => document.getElementById(id)?.focus();

export function ConfirmDialog(props: ConfirmDialogProps) {
  const { open, onClose, title, verb, action, focusAfter, children } = props;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  async function confirm() {
    setBusy(true);
    setError("");
    const problem = await action();
    setBusy(false);
    if (problem) return setError(problem.message);
    done.current = true;
    onClose();
  }

  // The browser has already put focus back on the opener by the time this runs.
  function handleClose() {
    setError("");
    onClose();
    if (done.current) focusOn(focusAfter);
    done.current = false;
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title={title}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="destructive" busy={busy} onClick={() => void confirm()}>
            {verb}
          </Button>
        </>
      }
    >
      {children}
      <Notice tone="alert">{error}</Notice>
    </Dialog>
  );
}
