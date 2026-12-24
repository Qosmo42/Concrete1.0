import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, KeyRound, RefreshCw, UserRound } from 'lucide-react';
import { orchestratorApi } from '../orchestratorApi';
import type {
  AccountKind,
  AccountKindOverview,
  AccountProfile,
  AccountSignInLaunch,
  AccountSignInMethod,
  AccountsOverview,
} from '../orchestratorTypes';
import { CopyableCommandBlock } from './CopyableCommandBlock';
import './SystemControls.css';
import './ConnectedAccounts.css';

// Owner-level accounts for the three outside executors. Separate from a project's
// Permissions & Agents, which only decide whether a project may use an executor at all.

const SIGN_IN_VIEW: Record<string, { label: string; badge: string }> = {
  SIGNED_IN: { label: 'Signed in', badge: 'badge-green' },
  NOT_SIGNED_IN: { label: 'Not signed in', badge: 'badge-amber' },
  UNVERIFIABLE: { label: 'Cannot be confirmed', badge: 'badge-amber' },
  CHECK_FAILED: { label: 'Check failed', badge: 'badge-red' },
  CLI_MISSING: { label: 'Not installed', badge: 'badge-red' },
  NOT_CHECKED: { label: 'Not checked yet', badge: 'badge-slate' },
};

const PHASE_VIEW: Record<string, { label: string; badge: string }> = {
  SIGNING_IN: { label: 'Signing in…', badge: 'badge-slate' },
  VERIFYING: { label: 'Checking sign-in…', badge: 'badge-slate' },
  RETRYING: { label: 'Waiting for network…', badge: 'badge-slate' },
};
const OWNER_STOPPED = new Set(['CANCELLED', 'WINDOW_CLOSED']);
const POLL_MS = 1500;

const phaseOf = (p: AccountProfile): string | null => {
  const phase = p.sign_in_attempt?.phase;
  return phase && phase !== 'ENDED' ? phase : null;
};

/** "Signed in" is shown only once the account itself has been checked, never while a sign-in is still open. */
const viewOf = (p: AccountProfile) =>
  PHASE_VIEW[phaseOf(p) || ''] ||
  (p.status.sign_in === 'NOT_SIGNED_IN' && p.sign_in_attempt?.message && !OWNER_STOPPED.has(p.sign_in_attempt.outcome || '')
    ? { label: 'Sign-in not finished', badge: 'badge-amber' }
    : null) ||
  SIGN_IN_VIEW[p.status.sign_in] || SIGN_IN_VIEW.NOT_CHECKED;

function formatWhen(iso?: string | null): string {
  if (!iso) return 'never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function formatReset(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return ` · resets ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

function errorText(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  return raw.replace(/^ACCOUNT_CHANGE_REFUSED:\s*/, '');
}

const AUTH_LABEL: Record<string, string> = {
  chatgpt_subscription: 'ChatGPT sign-in (Codex does not report the email)',
  claude_subscription: 'Claude subscription sign-in',
  antigravity_subscription: 'Google sign-in',
};

const EVENT_LABEL: Record<string, string> = {
  connect: 'Connected',
  switch: 'Switched to',
  disconnect: 'Disconnected',
  rename: 'Renamed',
  sign_in: 'Signed in',
};

type Pending = { profileId: string; action: 'switch' | 'disconnect' } | null;

export const ConnectedAccountsView: React.FC = () => {
  const [data, setData] = useState<AccountsOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [connectKind, setConnectKind] = useState<AccountKind | null>(null);
  const [connectLabel, setConnectLabel] = useState('');
  const [launches, setLaunches] = useState<Record<string, AccountSignInLaunch>>({});

  const openSignIns = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const next = await orchestratorApi.getAccounts();
      const stillOpen = new Set<string>();
      for (const k of next.kinds) {
        for (const p of k.profiles) {
          const phase = phaseOf(p);
          if (phase && phase !== 'READING_DETAILS') stillOpen.add(p.profile_id);
          else if (openSignIns.current.has(p.profile_id) && p.status.sign_in === 'SIGNED_IN' && !p.sign_in_attempt?.message) {
            setNotice({
              tone: 'success',
              text: `${k.display_name}: ${p.label} is signed in.${p.active ? '' : ' It is not used until you choose Use this account.'}`,
            });
          }
        }
      }
      openSignIns.current = stillOpen;
      setData(next);
      setLoadError(null);
    } catch (err: unknown) {
      setLoadError(errorText(err, 'Unable to load connected accounts.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // While a sign-in is open, follow it; nothing is asked when none is. Coming back to the window refreshes at once.
  const following = (data?.kinds || []).some((k) => k.profiles.some((p) => phaseOf(p) !== null));
  useEffect(() => {
    if (!following) return undefined;
    let timer = 0;
    let stopped = false;
    const tick = async () => {
      await load();
      if (!stopped) timer = window.setTimeout(tick, POLL_MS);
    };
    timer = window.setTimeout(tick, POLL_MS);
    const now = () => {
      if (document.visibilityState === 'visible') void load();
    };
    window.addEventListener('focus', now);
    document.addEventListener('visibilitychange', now);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener('focus', now);
      document.removeEventListener('visibilitychange', now);
    };
  }, [following, load]);

  const run = async (key: string, fn: () => Promise<string | null>) => {
    setBusy(key);
    setNotice(null);
    try {
      const msg = await fn();
      if (msg) setNotice({ tone: 'success', text: msg });
    } catch (err: unknown) {
      setNotice({ tone: 'danger', text: errorText(err, 'That did not work.') });
    } finally {
      setBusy(null);
      setPending(null);
      await load();
    }
  };

  const handleConnect = (kind: AccountKindOverview) =>
    run(`connect:${kind.kind}`, async () => {
      const res = await orchestratorApi.connectAccount(kind.kind, connectLabel.trim());
      setLaunches((prev) => ({ ...prev, [res.profile.profile_id]: res.sign_in }));
      setConnectKind(null);
      setConnectLabel('');
      return null;
    });

  const handleSignIn = (p: AccountProfile, signInMethod?: AccountSignInMethod) =>
    run(`signin:${p.profile_id}`, async () => {
      const res = await orchestratorApi.signInAccount(p.profile_id, signInMethod);
      setLaunches((prev) => ({ ...prev, [p.profile_id]: res.sign_in }));
      return null;
    });

  const handleReopenPage = (p: AccountProfile) =>
    run(`reopen:${p.profile_id}`, async () => {
      await orchestratorApi.reopenAccountSignInPage(p.profile_id);
      return 'The sign-in page is opening again in your browser.';
    });

  const handleCancelSignIn = (p: AccountProfile) =>
    run(`cancel:${p.profile_id}`, async () => {
      await orchestratorApi.cancelAccountSignIn(p.profile_id);
      return null;
    });

  const handleCheck = (p: AccountProfile) =>
    run(`check:${p.profile_id}`, async () => {
      const res = await orchestratorApi.checkAccount(p.profile_id);
      return `${p.label}: ${(SIGN_IN_VIEW[res.status.sign_in] || SIGN_IN_VIEW.NOT_CHECKED).label.toLowerCase()}.`;
    });

  const handleSwitch = (p: AccountProfile, name: string) =>
    run(`switch:${p.profile_id}`, async () => {
      await orchestratorApi.activateAccount(p.profile_id);
      return `${name} now uses ${p.label}. Models and routing were refreshed for it.`;
    });

  const handleDisconnect = (p: AccountProfile) =>
    run(`disconnect:${p.profile_id}`, async () => {
      const res = await orchestratorApi.disconnectAccount(p.profile_id);
      const signOut = res.sign_out.ran
        ? res.sign_out.ok
          ? 'Signed out and removed.'
          : 'Removed. The sign-out command did not confirm; its local sign-in files were deleted.'
        : 'Removed.';
      return `${p.label}: ${signOut}`;
    });

  const locked = data ? !data.changes_allowed : false;
  const labelFor = (profileId: string): string => {
    for (const k of data?.kinds || []) {
      const p = k.profiles.find((x) => x.profile_id === profileId);
      if (p) return `${k.display_name}: ${p.label}`;
    }
    return 'a removed account';
  };

  const renderProfile = (kind: AccountKindOverview, p: AccountProfile) => {
    const view = viewOf(p);
    const phase = phaseOf(p);
    const attemptMessage = p.sign_in_attempt?.message;
    const settled = phase === null || phase === 'READING_DETAILS';
    const launch = launches[p.profile_id];
    const browserOpen = phase === 'SIGNING_IN' && p.sign_in_attempt?.method === 'browser';
    // The link-and-code sign-in stays as the way back when the browser one cannot be used.
    const offerCode =
      !phase &&
      p.can_sign_in &&
      p.status.sign_in !== 'SIGNED_IN' &&
      (p.sign_in_methods || []).length > 1 &&
      (p.sign_in_attempt?.method === 'browser' || (launch && !launch.launched));
    const isPending = pending?.profileId === p.profile_id;
    const disabled = busy !== null;
    return (
      <li key={p.profile_id} className="account-row" data-testid={`account-row-${p.profile_id}`} aria-current={p.active ? 'true' : undefined}>
        <div className="account-row-main">
          <UserRound size={16} aria-hidden="true" />
          <div className="account-row-text">
            <strong>
              {p.label}
              {p.active && <span className="account-in-use">In use</span>}
            </strong>
            <small>
              {p.status.identity_masked ||
                (p.status.sign_in === 'SIGNED_IN' && p.status.auth_method && AUTH_LABEL[p.status.auth_method]) ||
                (p.uses_computer_sign_in ? `${kind.display_name}'s own sign-in on this computer` : 'Account not reported')}
              {p.status.plan ? ` · ${p.status.plan}` : ''}
              {` · checked ${formatWhen(p.status.checked_at)}`}
            </small>
          </div>
          <span className={`badge ${view.badge}`}>{view.label}</span>
        </div>

        {(attemptMessage || phase) && (
          <p className="account-row-detail account-sign-in-message" role={phase ? 'status' : 'alert'}>
            {attemptMessage ||
              (phase === 'VERIFYING'
                ? p.sign_in_attempt?.method === 'browser'
                  ? 'The browser sign-in has ended. Deciplain is checking the account.'
                  : 'The sign-in window has closed. Deciplain is checking the account.'
                : 'Signed in. Reading its models and remaining quota; this can take a minute.')}
          </p>
        )}
        {!phase && !attemptMessage && p.status.detail && p.status.sign_in !== 'SIGNED_IN' && (
          <p className="account-row-detail">
            {p.status.sign_in === 'NOT_SIGNED_IN'
              ? p.can_sign_in
                ? 'This account is not signed in. Choose Sign in.'
                : `Sign in with ${kind.display_name} itself on this computer, then choose Check sign-in.`
              : p.status.detail}
          </p>
        )}
        {!phase && p.status.note && p.status.sign_in === 'SIGNED_IN' && <p className="account-row-detail">{p.status.note}</p>}

        {settled && (p.active || p.models || p.quota_groups) && kind.capabilities.models && (
          <div className="account-models">
            {p.quota_groups && p.quota_groups.length > 0 && (
              <ul className="account-quota" aria-label="Remaining quota">
                {p.quota_groups.map((g, i) => (
                  <li key={`${g.name}-${i}`}>
                    <span>{g.name}</span>
                    <strong>
                      {g.remaining_fraction == null ? 'unknown' : `${Math.round(g.remaining_fraction * 100)}% left`}
                      {formatReset(g.reset_time)}
                    </strong>
                  </li>
                ))}
              </ul>
            )}
            {p.models && p.models.length > 0 ? (
              <details className="tech-details">
                <summary>{p.models.length} models available to this account</summary>
                <div className="tech-details-body">
                  <p>{p.models.join(', ')}</p>
                </div>
              </details>
            ) : (
              !phase && !p.status.note && <p className="system-control-note">Models not read yet. Choose Check sign-in.</p>
            )}
          </div>
        )}

        {launch && !launch.launched && launch.reason && p.status.sign_in !== 'SIGNED_IN' && <p className="account-row-detail">{launch.reason}</p>}
        {p.sign_in_command && !phase && p.status.sign_in !== 'SIGNED_IN' && ((launch && !launch.launched) || p.sign_in_attempt?.outcome === 'NOT_STARTED') && (
          <CopyableCommandBlock command={p.sign_in_command} label="Sign-in command (if the window did not open)" />
        )}

        {isPending ? (
          <div className="account-confirm" role="group" aria-label="Confirm account change">
            <p>
              {pending?.action === 'switch'
                ? `Use “${p.label}” for ${kind.display_name}? New runs will use this account; nothing running is affected.`
                : `Disconnect “${p.label}”? ${kind.display_name} signs out of it and Deciplain deletes its private sign-in folder.`}
            </p>
            <button
              type="button"
              className={`btn ${pending?.action === 'disconnect' ? 'btn-danger' : 'btn-primary'} btn-sm`}
              disabled={disabled}
              onClick={() => (pending?.action === 'switch' ? handleSwitch(p, kind.display_name) : handleDisconnect(p))}
            >
              {pending?.action === 'switch' ? 'Confirm switch' : 'Confirm disconnect'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="account-actions">
            {browserOpen && (
              <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={() => handleReopenPage(p)}>
                <ExternalLink size={13} aria-hidden="true" />
                Open sign-in page again
              </button>
            )}
            {(phase === 'SIGNING_IN' || phase === 'RETRYING') && (
              <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={() => handleCancelSignIn(p)}>
                {phase === 'RETRYING' ? 'Stop trying' : 'Cancel sign-in'}
              </button>
            )}
            {browserOpen && (
              <button type="button" className="btn btn-ghost btn-sm" disabled={disabled || (p.active && locked)} onClick={() => handleSignIn(p, 'code')}>
                Use a code instead
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={disabled || !kind.cli_installed || phase === 'VERIFYING' || phase === 'READING_DETAILS'}
              onClick={() => handleCheck(p)}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {busy === `check:${p.profile_id}` ? 'Checking…' : 'Check sign-in'}
            </button>
            {p.can_sign_in && !phase && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={disabled || !kind.cli_installed || (p.active && locked)}
                onClick={() => handleSignIn(p)}
              >
                <KeyRound size={13} aria-hidden="true" />
                Sign in
              </button>
            )}
            {offerCode && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={disabled || !kind.cli_installed || (p.active && locked)}
                onClick={() => handleSignIn(p, 'code')}
              >
                Sign in with a code
              </button>
            )}
            {!p.active && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={disabled || locked || !settled || p.status.sign_in !== 'SIGNED_IN'}
                title={!settled || p.status.sign_in !== 'SIGNED_IN' ? 'Available once this account is signed in.' : undefined}
                onClick={() => setPending({ profileId: p.profile_id, action: 'switch' })}
              >
                Use this account
              </button>
            )}
            {p.can_disconnect && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={disabled || phase !== null || (p.active && locked)}
                onClick={() => setPending({ profileId: p.profile_id, action: 'disconnect' })}
              >
                Disconnect
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="page-container system-controls connected-accounts" data-testid="connected-accounts">
      <header className="system-controls-heading">
        <h1>Connected accounts</h1>
        <p>
          The accounts Deciplain uses to run Codex, Claude Code and Antigravity. They belong to you, not to a project: each
          project&apos;s Permissions &amp; Agents only decide whether it may use these tools.
        </p>
      </header>

      {loadError && (
        <div className="banner banner-danger" role="alert">
          <span className="break-anywhere">{loadError}</span>
        </div>
      )}
      {notice && (
        <div className={`banner banner-${notice.tone}`} role={notice.tone === 'danger' ? 'alert' : 'status'}>
          <span className="break-anywhere">{notice.text}</span>
        </div>
      )}
      {data && locked && (
        <div className="banner banner-warn" role="status" data-testid="accounts-locked">
          <span>
            Switching and disconnecting are paused while work is in progress, so running tasks keep the account they started with:{' '}
            {data.active_execution.map((b) => `${b.label} (${b.reasons.join(', ')})`).join('; ')}.
          </span>
        </div>
      )}

      {data?.kinds.map((kind) => {
        const active = kind.profiles.find((p) => p.active) || null;
        const view = !kind.cli_installed
          ? SIGN_IN_VIEW.CLI_MISSING
          : active
          ? viewOf(active)
          : { label: 'No account', badge: 'badge-slate' };
        return (
          <section key={kind.kind} className="card" aria-labelledby={`acct-${kind.kind}`} data-testid={`account-card-${kind.kind}`}>
            <div className="card-header">
              <h2 id={`acct-${kind.kind}`} className="card-title">
                <span>{kind.display_name}</span>
              </h2>
              <span className={`badge ${view.badge}`}>{view.label}</span>
            </div>
            {!kind.cli_installed && (
              <p className="system-control-note">
                The <code>{kind.cli_command}</code> command-line tool is not installed on this computer. Install it from its
                provider, then come back here to connect an account.
              </p>
            )}
            <p className="system-control-note">{kind.capabilities.note}</p>
            <ul className="account-list">{kind.profiles.map((p) => renderProfile(kind, p))}</ul>
            {kind.profiles.length === 0 && <p className="system-control-note">No account connected.</p>}

            {connectKind === kind.kind ? (
              <form
                className="account-connect"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleConnect(kind);
                }}
              >
                <label htmlFor={`acct-label-${kind.kind}`}>Name for this account</label>
                <input
                  id={`acct-label-${kind.kind}`}
                  type="text"
                  maxLength={60}
                  value={connectLabel}
                  placeholder="For example: Work"
                  onChange={(e) => setConnectLabel(e.target.value)}
                  autoFocus
                />
                <p className="system-control-note">
                  Deciplain makes a private sign-in folder and opens {kind.display_name}&apos;s own sign-in in a terminal
                  window. You sign in there; Deciplain never sees your password or tokens. When you finish, the window closes
                  and Deciplain checks the account by itself. It is not used until you switch to it.
                </p>
                <div className="account-actions">
                  <button type="submit" className="btn btn-primary btn-sm" disabled={busy !== null}>
                    {busy === `connect:${kind.kind}` ? 'Opening sign-in…' : 'Connect and sign in'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConnectKind(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="account-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy !== null || !kind.cli_installed}
                  onClick={() => {
                    setConnectKind(kind.kind);
                    setConnectLabel('');
                  }}
                >
                  Connect another account
                </button>
              </div>
            )}
          </section>
        );
      })}

      {data && (
        <section className="card" aria-labelledby="acct-rules">
          <div className="card-header">
            <h2 id="acct-rules" className="card-title">
              <span>How accounts are used</span>
            </h2>
          </div>
          <ul className="account-rules">
            <li>Only you switch accounts. Deciplain never changes accounts on its own, including when a quota runs out.</li>
            <li>Accounts never change while work is in progress, and each run records which account it used.</li>
            <li>Sign-in uses each tool&apos;s own official sign-in. Tokens stay in that tool&apos;s files in a private folder that only runs can see.</li>
            <li>Use only accounts you are allowed to use under each provider&apos;s terms.</li>
          </ul>
          {data.recent_events.length > 0 && (
            <details className="tech-details">
              <summary>Recent account changes</summary>
              <div className="tech-details-body">
                <ul className="account-events">
                  {data.recent_events.map((ev, i) => (
                    <li key={`${ev.at}-${i}`}>
                      {formatWhen(ev.at)} ·{' '}
                      {ev.action === 'sign_in' && ev.outcome !== 'SIGNED_IN' ? 'Sign-in not finished' : EVENT_LABEL[ev.action] || ev.action} ·{' '}
                      {labelFor(ev.profile_id)}
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          )}
        </section>
      )}
    </div>
  );
};

export default ConnectedAccountsView;
