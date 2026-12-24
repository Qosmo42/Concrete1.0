import { useEffect, useState, type FormEvent } from 'react';
import { getTotpSecondsRemaining, verifyTotpCode } from '../lib/totp';
import { LockIcon } from './Icons';

interface TotpLockScreenProps {
  secret: string;
  accountName: string;
  onUnlock: () => void;
}

export function TotpLockScreen({ secret, accountName, onUnlock }: TotpLockScreenProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => getTotpSecondsRemaining(30));

  useEffect(() => {
    const id = setInterval(() => {
      setSecondsLeft(getTotpSecondsRemaining(30));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (code.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await verifyTotpCode(secret, code);
      if (ok) onUnlock();
      else {
        setError('Invalid 6-digit code. Try the current code from your authenticator app.');
        setCode('');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-[100dvh] w-screen items-center justify-center overflow-y-auto bg-[var(--md-sys-color-surface)] p-4 text-[var(--md-sys-color-on-surface)]">
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-[92vw] flex-col items-center gap-4 rounded-[24px] bg-[var(--md-sys-color-surface-container)] p-6 text-center shadow-lg sm:max-w-sm"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-[20px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
          <LockIcon className="h-7 w-7" />
        </div>

        <div>
          <h1 className="text-xl font-semibold text-[var(--md-sys-color-on-surface)]">
            Phosphor LAN Locked
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
            Enter the 6-digit authenticator code for <span className="font-medium text-[var(--md-sys-color-on-surface)]">{accountName}</span>.
          </p>
        </div>

        {error && (
          <div className="w-full rounded-[16px] bg-[var(--md-sys-color-error-container)] px-3.5 py-2 text-xs text-[var(--md-sys-color-on-error-container)]">
            {error}
          </div>
        )}

        <div className="w-full">
          <div className="mb-1.5 flex items-center justify-between px-1 text-xs text-[var(--md-sys-color-on-surface-variant)]">
            <label htmlFor="unlock-totp-input">Authenticator code</label>
            <span className="tabular-nums">{secondsLeft}s left</span>
          </div>
          <input
            id="unlock-totp-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            className="w-full rounded-[28px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] px-4 py-3 text-center font-mono-data text-2xl font-semibold tracking-[0.35em] tabular-nums text-[var(--md-sys-color-on-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={busy || code.length !== 6}
          className="min-h-[46px] w-full rounded-[28px] bg-[var(--md-sys-color-primary)] px-5 text-sm font-medium text-[var(--md-sys-color-on-primary)] disabled:opacity-45"
        >
          {busy ? 'Verifying...' : 'Unlock'}
        </button>

        <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
          Verified offline with Web Crypto HMAC-SHA1
        </div>
      </form>
    </div>
  );
}
