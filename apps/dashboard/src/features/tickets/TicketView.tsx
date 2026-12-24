/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type ReactNode } from "react";
import { cx } from "@openmodmail/ui";
import { ErrorBlock, LoadingBlock } from "../../components/QueryState";
import { useTicket } from "./hooks";
import { TicketConversation } from "./TicketConversation";
import { TicketDetails } from "./TicketDetails";
import styles from "./Conversation.module.css";

/** Conversation + details sidebar for a ticket id. Used by Inbox (embedded) and /tickets/:ticketId. */
export function TicketView({ ticketId, backSlot }: { ticketId: string; backSlot?: ReactNode }) {
  const ticket = useTicket(ticketId);
  const [detailsOpen, setDetailsOpen] = useState(false);

  if (ticket.isPending) return <LoadingBlock label="Loading thread" />;
  if (ticket.isError)
    return (
      <ErrorBlock
        error={ticket.error}
        onRetry={() => void ticket.refetch()}
        title="Couldn’t load this thread"
      />
    );

  return (
    <div className={styles.view}>
      <TicketConversation
        ticket={ticket.data}
        backSlot={backSlot}
        onToggleDetails={() => setDetailsOpen((v) => !v)}
      />
      <aside
        className={cx(styles.side, detailsOpen && styles.sideOpen)}
        aria-label="Thread details"
      >
        <TicketDetails ticket={ticket.data} />
      </aside>
    </div>
  );
}
