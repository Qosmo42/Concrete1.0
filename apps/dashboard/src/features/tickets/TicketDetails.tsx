/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, RotateCcw, UserCheck, UserMinus } from "lucide-react";
import {
  Avatar,
  Button,
  ConfirmDialog,
  Field,
  PRIORITY_META,
  STATUS_META,
  Select,
  useToast,
} from "@openmodmail/ui";
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "@openmodmail/shared";
import { useAuth } from "../../auth/context";
import type { Ticket } from "../../api/types";
import { errorMessage, ErrorBlock } from "../../components/QueryState";
import { formatDateTime, formatDuration } from "../../lib/format";
import { describeEvent } from "./events";
import {
  useCategoryOptions,
  useStaffOptions,
  useTeamOptions,
  useTicketActions,
  useTicketEvents,
} from "./hooks";
import { TagsEditor } from "./TagsEditor";
import styles from "./Details.module.css";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}

/** Right-hand details: customer, controls, tags, timeline. Every control respects the user's permissions. */
export function TicketDetails({ ticket }: { ticket: Ticket }) {
  const { can, user } = useAuth();
  const toast = useToast();
  const a = useTicketActions(ticket.id);
  const [confirmClose, setConfirmClose] = useState(false);
  const events = useTicketEvents(ticket.id);
  const staff = useStaffOptions(can("staff.read"));
  const teams = useTeamOptions(can("staff.read"));
  const categories = useCategoryOptions(true);

  const closed = ticket.status === "CLOSED";
  const canEdit = can("tickets.reply");
  const canAssign = can("tickets.assign");
  const canClaim = can("tickets.claim");
  const canClose = can("tickets.close");
  const mine = ticket.assigneeId !== null && ticket.assigneeId === user?.id;
  const run = <T,>(m: { mutate: (v: T, o: { onError: (e: unknown) => void }) => void }, v: T) =>
    m.mutate(v, { onError: (e) => toast.error(errorMessage(e)) });
  const busy = a.update.isPending || a.assign.isPending || a.claim.isPending || a.unclaim.isPending;

  return (
    <div className={styles.details}>
      <Section title="Customer">
        <div className={styles.customer}>
          <Avatar name={ticket.customer.username} src={ticket.customer.avatarUrl} />
          <div className="grow">
            {can("customers.read") ? (
              <Link to={`/customers/${ticket.customer.id}`} className={styles.customerLink}>
                {ticket.customer.username}
              </Link>
            ) : (
              <strong>{ticket.customer.username}</strong>
            )}
            <div className="text-xs text-muted mono truncate">
              Discord ID {ticket.customer.discordId}
            </div>
          </div>
        </div>
      </Section>

      <Section title="Thread">
        <div className={styles.fields}>
          <Field label="Status">
            <Select
              size="sm"
              value={ticket.status}
              disabled={!canEdit || closed || busy}
              onChange={(e) => run(a.update, { status: e.target.value as TicketStatus })}
            >
              {TICKET_STATUSES.filter((s) => s !== "CLOSED" || closed).map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select
              size="sm"
              value={ticket.priority}
              disabled={!canEdit || closed || busy}
              onChange={(e) => run(a.update, { priority: e.target.value as TicketPriority })}
            >
              {TICKET_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Assigned to"
            hint={!can("staff.read") ? "Staff list unavailable for your role." : undefined}
          >
            <Select
              size="sm"
              value={ticket.assigneeId ?? ""}
              disabled={!canAssign || !can("staff.read") || closed || busy}
              onChange={(e) => run(a.assign, { userId: e.target.value || null })}
            >
              <option value="">Unassigned</option>
              {ticket.assignee && !staff.data?.some((s) => s.userId === ticket.assigneeId) && (
                <option value={ticket.assignee.id}>{ticket.assignee.displayName}</option>
              )}
              {staff.data?.map((s) => (
                <option key={s.userId} value={s.userId}>
                  {s.user.displayName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Team">
            <Select
              size="sm"
              value={ticket.teamId ?? ""}
              disabled={!canAssign || !can("staff.read") || closed || busy}
              onChange={(e) => run(a.assign, { teamId: e.target.value || null })}
            >
              <option value="">No team</option>
              {ticket.team && !teams.data?.some((t) => t.id === ticket.teamId) && (
                <option value={ticket.team.id}>{ticket.team.name}</option>
              )}
              {teams.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Category">
            <Select
              size="sm"
              value={ticket.categoryId ?? ""}
              disabled={!canEdit || closed || busy}
              onChange={(e) => run(a.update, { categoryId: e.target.value || null })}
            >
              <option value="">None</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className={styles.buttons}>
          {canClaim &&
            !closed &&
            (mine ? (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<UserMinus size={14} />}
                loading={a.unclaim.isPending}
                onClick={() => run(a.unclaim, undefined)}
              >
                Release
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<UserCheck size={14} />}
                loading={a.claim.isPending}
                onClick={() => run(a.claim, undefined)}
              >
                Claim
              </Button>
            ))}
          {canClose &&
            (closed ? (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<RotateCcw size={14} />}
                loading={a.reopen.isPending}
                onClick={() => run(a.reopen, undefined)}
              >
                Reopen
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<CheckCircle2 size={14} />}
                onClick={() => setConfirmClose(true)}
              >
                Close thread
              </Button>
            ))}
        </div>
      </Section>

      <Section title="Tags">
        <TagsEditor
          tags={ticket.tags}
          editable={canEdit && !closed}
          saving={a.update.isPending}
          onChange={(tags) => run(a.update, { tags })}
        />
      </Section>

      <Section title="Info">
        <dl className={styles.info}>
          <dt>Opened</dt>
          <dd>{formatDateTime(ticket.createdAt)}</dd>
          <dt>First response</dt>
          <dd>
            {ticket.firstResponseAt
              ? formatDuration(
                  new Date(ticket.firstResponseAt).getTime() - new Date(ticket.createdAt).getTime(),
                )
              : "—"}
          </dd>
          {ticket.closedAt && (
            <>
              <dt>Closed</dt>
              <dd>{formatDateTime(ticket.closedAt)}</dd>
            </>
          )}
        </dl>
      </Section>

      <Section title="History">
        {events.isError ? (
          <ErrorBlock
            error={events.error}
            onRetry={() => void events.refetch()}
            title="Couldn’t load history"
          />
        ) : events.isPending ? (
          <p className="text-muted text-sm">Loading…</p>
        ) : events.data.length === 0 ? (
          <p className="text-muted text-sm">No events yet.</p>
        ) : (
          <ol className={styles.timeline}>
            {[...events.data].reverse().map((e) => (
              <li key={e.id}>
                <span>{describeEvent(e)}</span>
                <time dateTime={e.createdAt}>{formatDateTime(e.createdAt)}</time>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <ConfirmDialog
        open={confirmClose}
        title={`Close thread #${ticket.number}?`}
        description="The customer’s Discord thread stays linked. You can reopen the thread at any time."
        confirmLabel="Close ticket"
        danger
        loading={a.close.isPending}
        onCancel={() => setConfirmClose(false)}
        onConfirm={() =>
          a.close.mutate(undefined, {
            onSuccess: () => setConfirmClose(false),
            onError: (e) => {
              setConfirmClose(false);
              toast.error(errorMessage(e));
            },
          })
        }
      />
    </div>
  );
}
