import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { orchestratorApi } from '../orchestratorApi';
import { NotionApprovalReview, NotionApprovalStatus, NotionApprovalTask, SharedNotionProjects } from '../orchestratorTypes';
import { AccessibleModal } from './AccessibleModal';
import './NotionApprovalDialog.css';
import { ARCHITECT } from '../roleNames';

/** First Notion page link in a text, or ''. Only prefills the dialog; it never approves anything. */
export function findNotionLink(text: string): string {
  return text.match(/https:\/\/(?:[\w-]+\.)*notion\.(?:so|com|site)\/[^\s<>"')]+/i)?.[0] ?? '';
}

const EXCLUDED_REASON: Record<Exclude<NotionApprovalTask['state'], 'INCLUDED'>, string> = {
  OWNER_HOLD: 'on Hold',
  ALREADY_DONE: 'already done',
  NO_INSTRUCTIONS: 'no instructions',
  NEEDS_SEPARATE_APPROVAL: 'asks for an action only you can allow',
  TEST_RECORD: 'test record',
};

const AGENT_NAME: Record<string, string> = { codex: 'Codex', claude_code: 'Claude Code' };

/** Server errors read "CODE: sentence"; the owner only needs the sentence. */
const plainError = (err: unknown): string =>
  (err instanceof Error ? err.message : 'Something went wrong. Try again.').replace(/^[A-Z][A-Z0-9_]{3,}:\s*/, '');

interface Props {
  projectId: string;
  conversationId: string | null;
  initialLink: string;
  onClose: () => void;
  onChanged: (message: string) => void;
}

export const NotionApprovalDialog: React.FC<Props> = ({ projectId, conversationId, initialLink, onClose, onChanged }) => {
  const [status, setStatus] = useState<NotionApprovalStatus | null>(null);
  const [shared, setShared] = useState<SharedNotionProjects | null>(null);
  const [link, setLink] = useState(initialLink);
  const [review, setReview] = useState<NotionApprovalReview | null>(null);
  const [busy, setBusy] = useState<'' | 'review' | 'approve' | 'revoke'>('');
  const [error, setError] = useState('');
  const open = useRef(true);

  useEffect(() => {
    open.current = true;
    orchestratorApi.getNotionApproval(projectId).then((s) => open.current && setStatus(s), (e) => open.current && setError(plainError(e)));
    // The list is a convenience; a pasted link works without it.
    orchestratorApi.listSharedNotionProjects().then((s) => open.current && setShared(s), () => undefined);
    return () => {
      open.current = false;
    };
  }, [projectId]);

  const act = useCallback(async (kind: 'review' | 'approve' | 'revoke', work: () => Promise<void>) => {
    setBusy(kind);
    setError('');
    try {
      await work();
    } catch (e) {
      if (!open.current) return;
      setError(plainError(e));
      if (kind === 'approve') setReview(null); // every confirmation is single-use, so start from a fresh review
    } finally {
      if (open.current) setBusy('');
    }
  }, []);

  const startReview = (ref: string) =>
    act('review', async () => {
      const r = await orchestratorApi.reviewNotionProject(projectId, ref, conversationId);
      if (open.current) setReview(r);
    });

  const approve = () =>
    act('approve', async () => {
      if (!review) return;
      const res = await orchestratorApi.approveNotionProject(projectId, review, conversationId);
      onChanged(
        res.execution.ready
          ? `You approved “${review.notion.title}”. Deciplain continues with its tasks on its own.`
          : `You approved “${review.notion.title}”. Nothing runs yet: ${res.execution.blockers.join(' ')}`
      );
      onClose();
    });

  const active = status?.approval ?? null;
  const revoke = () =>
    act('revoke', async () => {
      if (!active) return;
      const res = await orchestratorApi.revokeNotionApproval(projectId, active.decision_id);
      onChanged(
        `Approval withdrawn. ${res.withdrawn_work_items.length} unfinished task(s) stopped; finished work is kept.` +
          (res.separate_policy_active ? ' Background work you allowed separately in Project controls stays allowed.' : '')
      );
      onClose();
    });

  const included = review?.tasks.filter((t) => t.state === 'INCLUDED') ?? [];
  const excluded = review?.tasks.filter((t) => t.state !== 'INCLUDED') ?? [];
  const nothingToDo = review !== null && included.length === 0 && !review.brief.as_task;

  return (
    <AccessibleModal
      open
      title={review ? `Approve “${review.notion.title}”` : 'Notion project'}
      onClose={() => {
        if (busy !== 'approve' && busy !== 'revoke') onClose();
      }}
      footer={
        review ? (
          <>
            <button type="button" className="btn btn-secondary" disabled={busy !== ''} onClick={() => setReview(null)}>
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== '' || nothingToDo}
              onClick={() => void approve()}
              data-testid="approve-notion-project-btn"
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>{busy === 'approve' ? 'Approving…' : review.execution.ready ? 'Approve and start' : 'Approve this project'}</span>
            </button>
          </>
        ) : active ? undefined : (
          <button
            type="submit"
            form="notion-review-form"
            className="btn btn-primary"
            disabled={busy !== '' || !link.trim()}
            data-testid="review-notion-project-btn"
          >
            {busy === 'review' ? 'Reading Notion…' : 'Review project'}
          </button>
        )
      }
    >
      <div className="notion-approval">
        {error && (
          <div className="banner banner-danger" role="alert">
            <span>{error}</span>
          </div>
        )}

        {!review && active && (
          <section>
            <h3>Approved: {active.notion.title}</h3>
            <p className="notion-quiet">
              {new Date(active.approved_at_utc).toLocaleString()} · decision <code>{active.decision_id}</code>
            </p>
            {status && status.work_items.length > 0 && (
              <p>
                {status.work_items.filter((i) => i.status === 'COMPLETED_VERIFIED').length} of {status.work_items.length} tasks verified,{' '}
                {status.work_items.filter((i) => i.provenance === 'INHERITED_PROJECT_DELEGATION').length} added by Deciplain.
              </p>
            )}
            {status && status.new_or_changed_in_notion > 0 && (
              <p>{status.new_or_changed_in_notion} task(s) were added or changed in Notion since then. Review again to include them.</p>
            )}
            {status && !status.execution.ready && <p>Nothing runs yet. {status.execution.blockers.join(' ')}</p>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy !== ''} onClick={() => void startReview(active.notion.brief_page_id)}>
                {busy === 'review' ? 'Reading Notion…' : 'Review again'}
              </button>
              <button type="button" className="btn btn-danger btn-sm" disabled={busy !== ''} onClick={() => void revoke()}>
                {busy === 'revoke' ? 'Withdrawing…' : 'Withdraw approval'}
              </button>
            </div>
          </section>
        )}
        {!review && !active && status && status.state !== 'NO_ACTIVE_APPROVAL' && (
          <p>The earlier approval no longer applies, because the project folder, its rules or the stored record changed. Review the project again.</p>
        )}
        {!review && status && status.waiting_for_owner.length > 0 && (
          <section>
            <h3>Suggested by Deciplain, not started</h3>
            <ul>
              {status.waiting_for_owner.map((t, i) => (
                <li key={i}>
                  {t.title} <span className="notion-quiet">({t.status === 'REJECTED' ? 'outside what you approved' : 'needs your own decision'})</span>
                </li>
              ))}
            </ul>
            <p className="notion-quiet">To allow one that fits the limits, add it to the Notion project and review the project again here. Setting it to Approved in Notion is not enough.</p>
          </section>
        )}

        {!review && status && !active && (
          <form
            id="notion-review-form"
            style={{ display: 'grid', gap: 12 }}
            onSubmit={(e) => {
              e.preventDefault();
              void startReview(link.trim());
            }}
          >
            {shared && shared.projects.length > 0 && (
              <label>
                Shared Notion projects
                <select value={shared.projects.some((p) => p.page_id === link) ? link : ''} onChange={(e) => setLink(e.target.value)} disabled={busy !== ''}>
                  <option value="">Choose a project</option>
                  {shared.projects.map((p) => (
                    <option key={p.page_id} value={p.page_id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Notion project link
              <input type="text" value={link} onChange={(e) => setLink(e.target.value)} disabled={busy !== ''} placeholder="https://www.notion.so/…" autoComplete="off" spellCheck={false} />
            </label>
            <p className="notion-quiet">Deciplain reads the project and shows what you would approve. Nothing starts until you confirm.</p>
          </form>
        )}

        {review && (
          <>
            <section>
              <h3>What Deciplain will do</h3>
              {included.length > 0 && (
                <ul>
                  {included.map((t) => (
                    <li key={t.page_id}>{t.title}</li>
                  ))}
                </ul>
              )}
              {review.brief.as_task && included.length === 0 && <p>Build the project from its page; it has no separate tasks yet.</p>}
              {nothingToDo && <p>None of the tasks can be started from here.</p>}
              {review.brief.excerpt && <p className="notion-excerpt">{review.brief.excerpt}</p>}
            </section>
            {excluded.length > 0 && (
              <section>
                <h3>Not included</h3>
                <ul>
                  {excluded.map((t) => (
                    <li key={t.page_id}>
                      {t.title} <span className="notion-quiet">({EXCLUDED_REASON[t.state as keyof typeof EXCLUDED_REASON] ?? t.state})</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h3>Limits</h3>
              <ul>
                <li>
                  Changes only <code>{review.envelope.allowed_write_paths.join(', ')}</code> in <code>{review.workspace_path}</code>.
                </li>
                {review.envelope.execution.enables_workspace_writes && <li>Turns on file changes for this folder, which is read-only now.</li>}
                {review.execution.ready && (
                  <li>
                    Works in the background without asking again, until it is finished or you withdraw this approval. {ARCHITECT}’s model calls cost money and are
                    recorded.
                  </li>
                )}
                {review.envelope.execution.external_agents.length > 0 && (
                  <li>Also uses: {review.envelope.execution.external_agents.map((a) => AGENT_NAME[a] ?? a).join(', ')}.</li>
                )}
                <li>May add routine tasks needed to finish this project, inside those files.</li>
                <li>
                  Still needs you: deploying, publishing, commits or merges, deleting data, credentials, new spending, or anything outside these limits.
                </li>
                {review.notion.import_required && <li>Adds one row for this page to your shared Projects source.</li>}
              </ul>
            </section>
            {review.warnings.length > 0 && (
              <section>
                <h3>Please note</h3>
                <ul>
                  {review.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </section>
            )}
            {!review.execution.ready && (
              <p>Work will not start after you approve. {review.execution.blockers.join(' ')} You can change this in Project controls.</p>
            )}
          </>
        )}
      </div>
    </AccessibleModal>
  );
};
