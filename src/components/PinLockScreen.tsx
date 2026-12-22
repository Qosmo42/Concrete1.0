import React, { useEffect, useState } from 'react';
import { Delete, Lock, MapPin, ShieldAlert, ExternalLink } from 'lucide-react';
import { hashPin, loadPinLockState, savePinLockState } from '../lib/storage';

const MAX_ATTEMPTS = 7;
const LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes

interface Props {
  pinHash: string;
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<Props> = ({ pinHash, onUnlock }) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [lockState, setLockState] = useState(() => loadPinLockState());
  const [remainingSec, setRemainingSec] = useState(0);
  const [geoLink, setGeoLink] = useState<string | null>(null);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [geoError, setGeoError] = useState('');

  useEffect(() => {
    const updateTimer = () => {
      const diff = Math.max(0, Math.ceil((lockState.lockoutUntil - Date.now()) / 1000));
      setRemainingSec(diff);
      if (diff === 0 && lockState.lockoutUntil > 0) {
        const reset = { failedAttempts: 0, lockoutUntil: 0 };
        setLockState(reset);
        savePinLockState(reset);
      }
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(id);
  }, [lockState.lockoutUntil]);

  const isLockedOut = remainingSec > 0;

  const verifyPin = async (value: string) => {
    if (isLockedOut || !value) return;
    const h = await hashPin(value);
    if (h === pinHash) {
      const reset = { failedAttempts: 0, lockoutUntil: 0 };
      setLockState(reset);
      savePinLockState(reset);
      setDigits('');
      setError('');
      onUnlock();
      return;
    }

    const nextAttempts = lockState.failedAttempts + 1;
    if (nextAttempts >= MAX_ATTEMPTS) {
      const next = { failedAttempts: nextAttempts, lockoutUntil: Date.now() + LOCKOUT_MS };
      setLockState(next);
      savePinLockState(next);
      setDigits('');
      setError('Too many wrong attempts. App locked for 5 minutes.');
    } else {
      const next = { failedAttempts: nextAttempts, lockoutUntil: 0 };
      setLockState(next);
      savePinLockState(next);
      setDigits('');
      const left = MAX_ATTEMPTS - nextAttempts;
      setError(`Wrong PIN. ${left} attempt${left === 1 ? '' : 's'} left.`);
    }
  };

  const pushDigit = (d: string) => {
    if (isLockedOut || digits.length >= 6) return;
    setError('');
    setDigits((prev) => prev + d);
  };

  const handleEmergencyLocation = () => {
    setGeoError('');
    setGeoStatus('loading');
    if (!navigator.geolocation) {
      setGeoStatus('error');
      setGeoError('Geolocation is not supported on this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const mapsUrl = `https://maps.google.com/?q=${lat},${lng}`;
        const msg = `EMERGENCY: I need help. My live location: ${mapsUrl} (shared from DRFT AI)`;
        setGeoLink(`https://wa.me/?text=${encodeURIComponent(msg)}`);
        setGeoStatus('ready');
      },
      (err) => {
        setGeoStatus('error');
        setGeoError(err.message || 'Location permission denied. You can still open WhatsApp directly.');
        setGeoLink(`https://wa.me/?text=${encodeURIComponent('EMERGENCY: I need help right now. (Location unavailable)')}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090B0E] p-6 text-zinc-100">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mb-4">
            {isLockedOut ? (
              <ShieldAlert className="w-6 h-6 text-red-400" />
            ) : (
              <Lock className="w-6 h-6 text-amber-400" />
            )}
          </div>
          <h1 className="text-xl font-semibold tracking-tight">DRFT AI Locked</h1>
          <p className="text-sm text-zinc-400 mt-1.5">
            {isLockedOut
              ? `Try again in ${mins}:${String(secs).padStart(2, '0')}`
              : 'Enter your PIN to unlock'}
          </p>
        </div>

        <div className="flex items-center justify-center gap-3 mb-5 h-8" aria-label="PIN length">
          {Array.from({ length: Math.max(4, digits.length) }).map((_, i) => (
            <div
              key={i}
              className={`w-3.5 h-3.5 rounded-full transition-colors ${
                i < digits.length
                  ? 'bg-amber-400'
                  : 'bg-white/10 border border-white/15'
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="text-center text-xs text-red-400 mb-4 leading-relaxed">{error}</p>
        )}

        {!isLockedOut ? (
          <>
            <div className="grid grid-cols-3 gap-3 mb-4">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => pushDigit(n)}
                  className="min-h-[56px] rounded-2xl bg-white/[0.05] border border-white/[0.07] text-lg font-medium hover:bg-white/[0.1] active:scale-[0.97] transition cursor-pointer tabular-nums"
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setDigits((d) => d.slice(0, -1))}
                aria-label="Backspace"
                className="min-h-[56px] rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center text-zinc-300 hover:bg-white/[0.08] active:scale-[0.97] transition cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => pushDigit('0')}
                className="min-h-[56px] rounded-2xl bg-white/[0.05] border border-white/[0.07] text-lg font-medium hover:bg-white/[0.1] active:scale-[0.97] transition cursor-pointer tabular-nums"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => void verifyPin(digits)}
                disabled={digits.length < 4}
                className="min-h-[56px] rounded-2xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.97] transition cursor-pointer"
              >
                Unlock
              </button>
            </div>
            <p className="text-center text-xs text-zinc-500 tabular-nums">
              Attempts used: {lockState.failedAttempts} / {MAX_ATTEMPTS}
            </p>
          </>
        ) : (
          <div className="rounded-2xl border border-red-500/25 bg-red-500/10 p-5 text-center space-y-4">
            <p className="text-3xl font-mono font-semibold text-red-300 tabular-nums">
              {mins}:{String(secs).padStart(2, '0')}
            </p>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Too many wrong tries. Need urgent help? Tap Emergency to get your live location and share it via WhatsApp manually. No photo is taken and no message is sent automatically.
            </p>

            {geoStatus === 'idle' && (
              <button
                type="button"
                onClick={handleEmergencyLocation}
                className="w-full min-h-[48px] rounded-xl bg-red-600 text-white font-medium text-sm flex items-center justify-center gap-2 hover:bg-red-500 transition cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                <span>Emergency</span>
              </button>
            )}

            {geoStatus === 'loading' && (
              <div className="w-full min-h-[48px] rounded-xl bg-red-600/40 text-red-100 text-sm flex items-center justify-center">
                Getting your location...
              </div>
            )}

            {(geoStatus === 'ready' || geoStatus === 'error') && geoLink && (
              <div className="space-y-2">
                {geoError && <p className="text-xs text-amber-300">{geoError}</p>}
                <a
                  href={geoLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] rounded-xl bg-emerald-600 text-white font-medium text-sm flex items-center justify-center gap-2 hover:bg-emerald-500 transition"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Share Location on WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleEmergencyLocation}
                  className="min-h-[44px] px-4 text-xs text-zinc-400 hover:text-zinc-200 underline"
                >
                  Refresh location
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
