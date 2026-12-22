import { useEffect } from "react";
import { ShieldCheck, Sparkles, X } from "lucide-react";

interface AuthModalProps {
  open: boolean;
  signingIn: boolean;
  errorMessage: string;
  onClose: () => void;
  onGoogleSignIn: () => Promise<boolean>;
  onClearError: () => void;
}

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export default function AuthModal({
  open,
  signingIn,
  errorMessage,
  onClose,
  onGoogleSignIn,
  onClearError,
}: AuthModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-5 bg-black/45 backdrop-blur-sm"
      style={{ zIndex: 120 }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-heading"
        onClick={(e) => e.stopPropagation()}
        className="popover-drop relative w-full max-w-[440px] rounded-[28px] bg-[#fdf0e7] text-[var(--ink)] p-8 shadow-2xl border border-white/60"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-5 right-5 w-9 h-9 rounded-full bg-white/80 flex items-center justify-center hover:bg-white transition-colors"
        >
          <X size={17} />
        </button>

        <div className="mb-6">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-light)] mb-2">
            Modern Travel
          </p>
          <h2
            id="auth-modal-heading"
            className="font-display text-[34px] leading-[1.08] text-[var(--ink)]"
          >
            Welcome back
          </h2>
          <p className="mt-2.5 text-[14.5px] leading-relaxed text-[var(--ink-muted)]">
            Sign in to save your favorite stays, manage bookings, and publish verified guest reviews across devices.
          </p>
        </div>

        <button
          type="button"
          disabled={signingIn}
          onClick={async () => {
            onClearError();
            const ok = await onGoogleSignIn();
            if (ok) onClose();
          }}
          className="w-full flex items-center justify-center gap-3 py-3.5 px-5 rounded-full bg-white text-[var(--ink)] text-[15px] font-semibold shadow-sm border border-[var(--ink)]/12 hover:border-[var(--ink)]/35 hover:shadow-md transition-all disabled:opacity-60"
        >
          <GoogleIcon />
          <span>{signingIn ? "Signing in..." : "Continue with Google"}</span>
        </button>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 px-4 py-3 rounded-2xl bg-[#fef3f2] border border-[#fecdca] text-[#b42318] text-[13px] leading-snug"
          >
            {errorMessage}
          </div>
        )}

        <div className="mt-6 pt-5 border-t border-[var(--ink)]/10 space-y-2.5 text-[12.5px] text-[var(--ink-muted)]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={15} className="text-[#1f8f54] shrink-0" />
            <span>Private account data protected and visible only to you.</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Sparkles size={15} className="text-[var(--orange)] shrink-0" />
            <span>Automatic Verified Stay badges when you review a booked property.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
