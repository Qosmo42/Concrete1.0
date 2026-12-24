/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { Ban, CheckCircle2 } from "lucide-react";
import { Button, ConfirmDialog, Tooltip } from "@openmodmail/ui";
import { updateCustomer } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import { useAuth } from "../../auth/context";
import { useApiMutation } from "../../lib/useApiMutation";

export function BlockToggle({
  customerId,
  username,
  blocked,
}: {
  customerId: string;
  username: string;
  blocked: boolean;
}) {
  const { can } = useAuth();
  const allowed = can("settings.manage");
  const [open, setOpen] = useState(false);
  const m = useApiMutation(() => updateCustomer(customerId, { blocked: !blocked }), {
    success: blocked ? `${username} unblocked` : `${username} blocked`,
    invalidate: [qk.customer(customerId), qk.customers],
    onSuccess: () => setOpen(false),
    onError: () => setOpen(false),
  });
  return (
    <>
      <Tooltip content="Requires the settings.manage permission" disabled={allowed}>
        <Button
          variant={blocked ? "secondary" : "danger"}
          leftIcon={blocked ? <CheckCircle2 size={14} /> : <Ban size={14} />}
          disabled={!allowed}
          onClick={() => setOpen(true)}
        >
          {blocked ? "Unblock" : "Block"}
        </Button>
      </Tooltip>
      <ConfirmDialog
        open={open}
        danger={!blocked}
        title={blocked ? `Unblock ${username}?` : `Block ${username}?`}
        description={
          blocked
            ? "They will be able to open new threads through the bot again."
            : "They will no longer be able to open threads or message the bot."
        }
        confirmLabel={blocked ? "Unblock" : "Block"}
        loading={m.isPending}
        onConfirm={() => m.mutate()}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
