/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { Button, Textarea } from "@openmodmail/ui";
import { updateCustomer } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import { useApiMutation } from "../../lib/useApiMutation";
import styles from "../../components/shared.module.css";

const MAX = 5000;

/** Private staff notes. Editable only with tickets.note. */
export function CustomerNotes({
  customerId,
  notes,
  canEdit,
}: {
  customerId: string;
  notes: string;
  canEdit: boolean;
}) {
  const [draft, setDraft] = useState(notes);
  const [synced, setSynced] = useState(notes);
  // Adopt server changes (after save or refetch) unless the user has unsaved edits.
  if (notes !== synced) {
    if (draft === synced) setDraft(notes);
    setSynced(notes);
  }
  const save = useApiMutation((v: string) => updateCustomer(customerId, { notes: v }), {
    success: "Notes saved",
    invalidate: [qk.customer(customerId)],
  });
  const dirty = draft !== notes;
  return (
    <div className={styles.form}>
      <Textarea
        rows={6}
        value={draft}
        maxLength={MAX}
        readOnly={!canEdit}
        onChange={(e) => setDraft(e.target.value)}
        aria-label="Private notes"
        placeholder={canEdit ? "Notes only staff can see…" : "No notes."}
      />
      {canEdit && (
        <div className={styles.formActions}>
          <span className="text-sm text-muted grow">
            {draft.length}/{MAX} · never shown to the customer
          </span>
          <Button
            variant="ghost"
            disabled={!dirty || save.isPending}
            onClick={() => setDraft(notes)}
          >
            Reset
          </Button>
          <Button
            variant="primary"
            disabled={!dirty}
            loading={save.isPending}
            onClick={() => save.mutate(draft)}
          >
            Save notes
          </Button>
        </div>
      )}
    </div>
  );
}
