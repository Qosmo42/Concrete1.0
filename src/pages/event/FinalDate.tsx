import { useState } from "react";
import type { RankedWindow } from "../../../shared/rank.ts";
import type { ApiError } from "../../lib/api.ts";
import { longWindow } from "../../lib/dates.ts";
import { Button } from "../../ui/Button.tsx";
import { Card, Notice } from "../../ui/Surface.tsx";
import { canCome, total, Who } from "./Who.tsx";

type FinalDateProps = {
  window: RankedWindow;
  nameOf: (id: string) => string;
  /** Given to the host. */
  onReopen?: (() => Promise<ApiError | null>) | undefined;
  busy: boolean;
};

export function FinalDate({ window, nameOf, onReopen, busy }: FinalDateProps) {
  const [error, setError] = useState("");
  return (
    <Card as="section" tone="final" aria-labelledby="final-date" className="stack final-date">
      <h2 id="final-date" tabIndex={-1}>
        Final date
      </h2>
      <p className="final-date-when">{longWindow(window.slots)}</p>
      <p>
        {window.everyone
          ? "Everyone can come."
          : `${canCome(window)} of ${total(window)} said they can come.`}
      </p>
      <Who window={window} nameOf={nameOf} />
      {!onReopen && <p>Answers are closed unless the host reopens the event.</p>}
      {onReopen && (
        <div>
          <Button busy={busy} onClick={async () => setError((await onReopen())?.message ?? "")}>
            Reopen
          </Button>
        </div>
      )}
      <Notice tone="alert">{error}</Notice>
    </Card>
  );
}
