import React, { useState } from 'react';
import { ChevronRight, KeyRound, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { OrchestratorApiError, orchestratorApi } from '../orchestratorApi';
import { AuthSessionState } from '../orchestratorTypes';
import { CopyableCommandBlock } from './CopyableCommandBlock';
import { DeciplainLockup } from './Identity';

interface UnlockScreenProps {
  onUnlocked: (session: AuthSessionState) => void;
  onRetryTrustedUnlock?: () => Promise<boolean>;
  retryingTrustedUnlock?: boolean;
  backendNotice?: string | null;
}

function formatUnlockError(raw: string): string {
  if (raw.includes('UNLOCK_TOKEN_EXPIRED')) {
    return 'That unlock token has expired. Issue a fresh token from your terminal (no server restart needed) and paste it below.';
  }
  if (raw.includes('UNLOCK_TOKEN_ALREADY_USED')) {
    return 'That single-use unlock token was already used. Issue a fresh token from your terminal to sign in again.';
  }
  if (raw.includes('UNLOCK_RATE_LIMITED')) {
    return 'Too many failed unlock attempts. Wait a minute before trying again.';
  }
  if (raw.includes('UNLOCK_TOKEN_INVALID')) {
    return 'Unrecognized unlock token. Check the token printed in your local server terminal.';
  }
  return raw;
}

export const UnlockScreen: React.FC<UnlockScreenProps> = ({
  onUnlocked,
  onRetryTrustedUnlock,
  retryingTrustedUnlock = false,
  backendNotice,
}) => {
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);

  const handleRetryTrusted = async () => {
    if (!onRetryTrustedUnlock || retryingTrustedUnlock) return;
    setError(null);
    setRetryFeedback(null);
    const unlocked = await onRetryTrustedUnlock();
    if (!unlocked) {
      setRetryFeedback(
        'No active trusted launcher handoff was ready. Open Deciplain from your applications menu to arm a fresh 15-second handoff, or use emergency terminal recovery below.'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setError('Paste the single-use unlock token printed in your local server terminal.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const session = await orchestratorApi.unlock(trimmed);
      setToken('');
      onUnlocked(session);
    } catch (err: unknown) {
      setToken('');
      if (err instanceof OrchestratorApiError) {
        setError(formatUnlockError(err.detail));
      } else if (err instanceof Error) {
        setError(formatUnlockError(err.message));
      } else {
        setError('Unable to unlock local session.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      id="main-content"
      style={{
        minHeight: '100vh',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
        backgroundColor: 'var(--bg-canvas)',
      }}
    >
      <section
        aria-labelledby="unlock-heading"
        className="card"
        style={{
          width: 'min(430px, 100%)',
          padding: '28px 26px',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ minWidth: 0 }}>
            <h1 id="unlock-heading" style={{ margin: '0 0 6px', lineHeight: 1 }}>
              <DeciplainLockup height={34} />
            </h1>
            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
              Local workspace on <span className="mono">127.0.0.1</span>
            </p>
          </div>
        </div>

        <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          Open <strong>Deciplain</strong> from your applications menu (Start menu on Windows) to sign back in automatically without restarting background workers, or retry below if you just clicked the launcher.
        </p>

        {backendNotice && (
          <div className="banner banner-warn" role="status">
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
              <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
              <span className="break-anywhere">{backendNotice}</span>
            </div>
          </div>
        )}

        {onRetryTrustedUnlock && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={retryingTrustedUnlock || submitting}
              onClick={handleRetryTrusted}
              style={{ width: '100%', padding: '10px 14px' }}
              data-testid="retry-trusted-unlock-btn"
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>{retryingTrustedUnlock ? 'Checking trusted device...' : 'Retry Trusted Unlock'}</span>
            </button>
            {retryFeedback && (
              <div className="banner banner-info" role="status" style={{ fontSize: 'var(--fs-xs)' }}>
                <span className="break-anywhere">{retryFeedback}</span>
              </div>
            )}
          </div>
        )}

        <details className="tech-details">
          <summary>
            <ChevronRight size={13} aria-hidden="true" />
            <span>Emergency recovery: unlock with a single-use terminal token</span>
          </summary>
          <div className="tech-details-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.48 }}>
              Use this recovery path only when the system keyring is unavailable or the desktop launcher cannot arm a trusted handoff.
            </p>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label htmlFor="unlock-token-input" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Terminal unlock token
                </label>
                <input
                  id="unlock-token-input"
                  name="unlock_token"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="orch_unlock_..."
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  disabled={submitting}
                  className="mono"
                  style={{ width: '100%', padding: '10px 12px' }}
                />
              </div>

              {error && (
                <div className="banner banner-danger" role="alert">
                  <span className="break-anywhere">{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-secondary"
                disabled={submitting || !token.trim()}
                style={{ width: '100%', padding: '9px 14px' }}
              >
                <KeyRound size={14} aria-hidden="true" />
                <span>{submitting ? 'Unlocking...' : 'Unlock with Recovery Token'}</span>
              </button>
            </form>

            <CopyableCommandBlock
              label="Mint emergency recovery token (does not restart server or workers)"
              command="python3 -m integration.operator_cli session issue-unlock"
            />
          </div>
        </details>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
          <ShieldCheck size={13} color="var(--accent-green)" aria-hidden="true" />
          <span>Loopback-only · HttpOnly session · Protected by the system keyring &amp; in-app confirmation.</span>
        </div>
      </section>
    </main>
  );
};
