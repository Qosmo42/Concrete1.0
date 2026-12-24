import { useEffect, useState, type FormEvent } from 'react';
import { QrCanvas } from './QrCanvas';
import {
  buildOtpAuthUri,
  formatSecretGroups,
  generateBase32Secret,
  getTotpSecondsRemaining,
  verifyTotpCode,
} from '../lib/totp';
import { CheckIcon, CloseIcon, CopyIcon, LockIcon, ShieldIcon } from './Icons';

interface TotpModalProps {
  accountName: string;
  enabled: boolean;
  secret: string;
  onEnable: (secret: string) => void;
  onDisable: () => void;
  onLockNow: () => void;
  onClose: () => void;
}

export function TotpModal({
  accountName,
  enabled,
  secret,
  onEnable,
  onDisable,
  onLockNow,
  onClose,
}: TotpModalProps) {
  const [draftSecret, setDraftSecret] = useState(() => secret || generateBase32Secret(20));
  const [codeInput, setCodeInput] = useState('');
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [showQrWhenEnabled, setShowQrWhenEnabled] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => getTotpSecondsRemaining(30));

  useEffect(() => {
    const id = setInterval(() => {
      setSecondsLeft(getTotpSecondsRemaining(30));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const activeSecret = enabled ? secret : draftSecret;
  const otpUri = buildOtpAuthUri(activeSecret, accountName, 'PhosphorLAN');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeSecret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setStatus({ kind: 'error', text: 'Clipboard blocked. Copy the Base32 key manually.' });
    }
  }

  async function handleConfirmEnable(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    const ok = await verifyTotpCode(draftSecret, codeInput);
    if (!ok) {
      setStatus({
        kind: 'error',
        text: 'Invalid 6-digit code. Check your authenticator clock and try again.',
      });
      return;
    }
    onEnable(draftSecret);
    setCodeInput('');
    setStatus({
      kind: 'ok',
      text: 'Offline 2FA enabled. Opening this app again will require a 6-digit code.',
    });
  }

  async function handleConfirmDisable(e: FormEvent) {
    e.preventDefault();
    setStatus(null);
    const ok = await verifyTotpCode(secret, codeInput);
    if (!ok) {
      setStatus({ kind: 'error', text: 'Enter a valid current 6-digit code to disable 2FA.' });
      return;
    }
    onDisable();
    setCodeInput('');
    setDraftSecret(generateBase32Secret(20));
    setStatus({ kind: 'ok', text: '2FA disabled. App lock removed.' });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--md-sys-color-scrim)] p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[92vw] flex-col gap-4 overflow-y-auto rounded-[24px] bg-[var(--md-sys-color-surface-container-low)] p-5 shadow-xl sm:max-w-lg sm:p-6 md-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-base font-semibold text-[var(--md-sys-color-on-surface)]">
            <ShieldIcon className="h-5 w-5 text-[var(--md-sys-color-primary)]" />
            <span>Security &amp; Offline 2FA</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
          Optional app lock verified 100% offline with Web Crypto (HMAC-SHA1, 30-second step). Disabled by default. Your secret never leaves this device.
        </p>

        {status && (
          <div
            className={`rounded-[16px] px-3.5 py-2.5 text-xs ${
              status.kind === 'error'
                ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                : 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
            }`}
          >
            {status.text}
          </div>
        )}

        {!enabled ? (
          <form onSubmit={handleConfirmEnable} className="flex flex-col gap-4">
            <div className="flex flex-col items-center gap-4 rounded-[20px] bg-[var(--md-sys-color-surface-container)] p-4 sm:flex-row sm:items-start">
              <QrCanvas
                value={otpUri}
                label="TOTP Authenticator QR Code"
                maxPx={170}
                downloadName="phosphor-lan-2fa.png"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                <div className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                  Scan with any standard TOTP app, or enter this Base32 key manually:
                </div>
                <div className="break-all rounded-[14px] bg-[var(--md-sys-color-surface)] px-3 py-2 font-mono-data text-xs font-semibold tracking-wider text-[var(--md-sys-color-on-surface)]">
                  {formatSecretGroups(draftSecret)}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-surface)]"
                  >
                    {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSecret(generateBase32Secret(20));
                      setStatus(null);
                    }}
                    className="min-h-[38px] rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-surface)]"
                  >
                    Regenerate
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-[var(--md-sys-color-on-surface-variant)]">
                <label htmlFor="totp-verify-input">Enter 6-digit code to enable</label>
                <span className="tabular-nums">{secondsLeft}s</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  id="totp-verify-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-36 rounded-[28px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] px-4 py-2 text-center font-mono-data text-base font-semibold tracking-[0.25em] tabular-nums text-[var(--md-sys-color-on-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={codeInput.length !== 6}
                  className="min-h-[42px] rounded-[28px] bg-[var(--md-sys-color-primary)] px-5 text-xs font-medium text-[var(--md-sys-color-on-primary)] disabled:opacity-45 whitespace-nowrap"
                >
                  Enable 2FA
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-[var(--md-sys-color-primary-container)] px-4 py-3 text-xs text-[var(--md-sys-color-on-primary-container)]">
              <span className="font-semibold">App Lock active for {accountName}</span>
              <button
                type="button"
                onClick={onLockNow}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-primary)] px-4 text-xs font-medium text-[var(--md-sys-color-on-primary)]"
              >
                <LockIcon className="h-3.5 w-3.5" />
                Lock Now
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowQrWhenEnabled((v) => !v)}
                className="min-h-[40px] rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] px-4 text-xs font-medium text-[var(--md-sys-color-on-surface)]"
              >
                {showQrWhenEnabled ? 'Hide Setup QR' : 'Show Setup QR'}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] px-4 text-xs font-medium text-[var(--md-sys-color-on-surface)]"
              >
                {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Secret'}
              </button>
            </div>

            {showQrWhenEnabled && (
              <div className="flex flex-col items-center gap-2 rounded-[20px] bg-[var(--md-sys-color-surface-container)] p-4">
                <QrCanvas value={otpUri} label="Active TOTP QR Code" maxPx={170} />
                <div className="break-all font-mono-data text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  {formatSecretGroups(secret)}
                </div>
              </div>
            )}

            <form
              onSubmit={handleConfirmDisable}
              className="flex flex-col gap-2 border-t border-[var(--md-sys-color-outline-variant)]/50 pt-4"
            >
              <div className="flex items-center justify-between text-xs text-[var(--md-sys-color-on-surface-variant)]">
                <label htmlFor="totp-disable-input">Enter 6-digit code to disable 2FA</label>
                <span className="tabular-nums">{secondsLeft}s</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  id="totp-disable-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-36 rounded-[28px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] px-4 py-2 text-center font-mono-data text-base font-semibold tracking-[0.25em] tabular-nums text-[var(--md-sys-color-on-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={codeInput.length !== 6}
                  className="min-h-[42px] rounded-[28px] bg-[var(--md-sys-color-error-container)] px-5 text-xs font-medium text-[var(--md-sys-color-on-error-container)] disabled:opacity-45 whitespace-nowrap"
                >
                  Disable 2FA
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
