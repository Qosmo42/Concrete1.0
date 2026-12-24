/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useParams } from "react-router-dom";
import { BackLink } from "../../components/BackLink";
import { TicketView } from "../../features/tickets/TicketView";
import styles from "./TicketPage.module.css";

/** /tickets/:ticketId — the full-page conversation. */
export default function TicketPage() {
  const { ticketId = "" } = useParams();
  return (
    <div className={styles.page}>
      <TicketView
        key={ticketId}
        ticketId={ticketId}
        backSlot={<BackLink to="/tickets" label="Back to threads" />}
      />
    </div>
  );
}
