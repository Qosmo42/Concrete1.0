import { useState, type FormEvent } from 'react';
import { Lock, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { ServerConfigStatus } from '../types';

interface LoginGateProps {
  needsSetup: boolean;
  config: ServerConfigStatus | null;
  onAuthenticated: (token: string, config: ServerConfigStatus) => void;
}

export function LoginGate({ needsSetup, config, onAuthenticated }: LoginGateProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^\d{4,12}$/.test(pin.trim())) {
      setError('Enter a 4 to 12 digit numeric PIN.');
      return;
    }
    if (needsSetup && pin.trim() !== confirmPin.trim()) {
      setError('PIN confirmation does not match.');
      return;
    }

    setBusy(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        error?: string;
        config?: ServerConfigStatus;
      };
      if (!res.ok || !data.ok || !data.token || !data.config) {
        setError(data.error || 'Authentication failed.');
        setPin('');
        return;
      }
      onAuthenticated(data.token, data.config);
    } catch {
      setError('Cannot reach local JARVIS server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden">
      <div className="pointer-events-none fixed inset-0 hud-hex-grid opacity-80" />
      <div className="pointer-events-none fixed inset-0 hud-scanlines" />

      <div className="relative z-10 w-full max-w-md hud-panel hud-enter rounded-[2px] p-7">
        <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -left-[1px] h-4 w-4 border-t-2 border-l-2 border-cyan-400" />
        <span aria-hidden="true" className="pointer-events-none absolute -top-[1px] -right-[1px] h-4 w-4 border-t-2 border-r-2 border-cyan-400" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -left-[1px] h-4 w-4 border-b-2 border-l-2 border-cyan-400" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-[1px] -right-[1px] h-4 w-4 border-b-2 border-r-2 border-cyan-400" />

        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-full border border-cyan-400/60 bg-cyan-500/10 flex items-center justify-center mb-3 shadow-[0_0_24px_rgba(34,211,238,0.28)]">
            {needsSetup ? (
              <ShieldCheck className="w-6 h-6 text-amber-300" />
            ) : (
              <Lock className="w-6 h-6 text-cyan-300" />
            )}
          </div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold tracking-[0.26em] text-cyan-200">
            JARVIS
          </h1>
          <p className="text-xs font-mono tracking-[0.14em] text-slate-400 mt-1">
            {config ? `${config.mode} MODE · ${config.platform}` : 'AUTHORIZATION REQUIRED'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="jarvis-pin"
              className="block text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300 mb-1.5"
            >
              {needsSetup ? 'Create Session PIN (4–12 digits)' : 'Enter JARVIS_PIN'}
            </label>
            <input
              id="jarvis-pin"
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
              placeholder="••••"
              className="w-full px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] bg-slate-950/90 border border-cyan-500/40 rounded-[2px] text-cyan-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-300 focus:ring-1 focus:ring-cyan-400/40"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="jarvis-pin-confirm"
                className="block text-[11px] font-mono uppercase tracking-[0.14em] text-cyan-300 mb-1.5"
              >
                Confirm Session PIN
              </label>
              <input
                id="jarvis-pin-confirm"
                type="password"
                inputMode="numeric"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="••••"
                className="w-full px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] bg-slate-950/90 border border-cyan-500/40 rounded-[2px] text-cyan-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-300 focus:ring-1 focus:ring-cyan-400/40"
              />
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-500/40 px-3 py-2 rounded-[2px]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 text-xs font-[var(--font-display)] font-semibold tracking-[0.2em] uppercase bg-cyan-500/22 hover:bg-cyan-500/32 border border-cyan-400/70 text-cyan-100 rounded-[2px] transition-colors cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Verifying…' : needsSetup ? 'Set PIN & Unlock' : 'Unlock HUD'}
          </button>
        </form>

        {config && config.warnings.length > 0 && (
          <div className="mt-5 pt-4 border-t border-cyan-500/20 space-y-2">
            {config.warnings.slice(0, 2).map((w, idx) => (
              <div key={idx} className="flex items-start gap-2 text-[11px] text-amber-200/90 leading-snug">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
