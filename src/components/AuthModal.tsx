import React, { useEffect } from 'react';
import {
  AlertCircle,
  BookOpen,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { AuthSessionUser, PortalMode } from '../shared/auth.ts';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  portalMode: PortalMode;
  onPortalModeChange: (mode: PortalMode) => void;
  onSignInGoogle: () => void;
  onContinueAsGuest: () => void;
  onEnterStudentWorkbench: () => void;
  onSignOut: () => void;
  isSigningIn: boolean;
  authError: string | null;
  sessionUser: AuthSessionUser | null;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  portalMode,
  onPortalModeChange,
  onSignInGoogle,
  onContinueAsGuest,
  onEnterStudentWorkbench,
  onSignOut,
  isSigningIn,
  authError,
  sessionUser,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isAdminTab = portalMode === 'admin';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fixora-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040407]/88 p-4"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-white/10 bg-[#0C0C14] p-6 sm:p-8 shadow-2xl">
        {/* Subtle violet top glow hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/60 to-transparent"
        />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <svg
              width="24"
              height="24"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="28" height="28" rx="7" fill="#141126" />
              <rect x="0.5" y="0.5" width="27" height="27" rx="6.5" stroke="#7C3AED" strokeOpacity="0.45" />
              <path
                d="M11 9.5L6.5 14L11 18.5"
                stroke="#C4B5FD"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M17 9.5L21.5 14L17 18.5"
                stroke="#60A5FA"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="14" cy="14" r="1.6" fill="#F8FAFC" />
            </svg>
            <span className="font-display text-sm font-bold tracking-tight text-white">
              FIXORA Access
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in modal"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Role Portal Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Login portal role"
          className="mt-6 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#07070C] p-1"
        >
          <button
            role="tab"
            type="button"
            aria-selected={!isAdminTab}
            onClick={() => onPortalModeChange('user')}
            className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              !isAdminTab
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            Student / User
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={isAdminTab}
            onClick={() => onPortalModeChange('admin')}
            className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              isAdminTab
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Administrator
          </button>
        </div>

        {/* Portal Description */}
        <div className="mt-6">
          <p className="text-xs font-medium text-violet-300">
            {isAdminTab ? 'Administrator Console Access' : 'Learner Studio Access'}
          </p>
          <h2 id="fixora-auth-title" className="mt-1 font-display text-2xl font-bold text-white">
            {isAdminTab ? 'Sign in as Administrator' : 'Sign in to FIXORA'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            {isAdminTab
              ? 'Manage registered learners, delegate admin permissions, review cloud snippets, and curate official Sample Code lessons.'
              : 'Sync saved code explanations to the cloud, revisit your study library across sessions, and unlock all FIXORA tools.'}
          </p>
        </div>

        {/* Role Access Checklist */}
        <ul className="mt-5 space-y-2 border-y border-white/10 py-4 text-xs text-slate-300">
          {isAdminTab ? (
            <>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>View user directory and assign administrator roles</span>
              </li>
              <li className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
                <span>Publish and curate official starter lessons for learners</span>
              </li>
            </>
          ) : (
            <>
              <li className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
                <span>Save analyzed snippets and explanations to your cloud library</span>
              </li>
              <li className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
                <span>Full access to Explain, Debug, Fix My Code, Tutor, and Mentor</span>
              </li>
            </>
          )}
        </ul>

        {/* Signed-in non-admin trying Admin portal OR Auth error */}
        {authError && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-rose-500/30 bg-rose-950/40 p-3.5 text-xs leading-relaxed text-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <div className="space-y-2">
                <p>{authError}</p>
                {sessionUser && !sessionUser.isAdmin && isAdminTab && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onEnterStudentWorkbench}
                      className="rounded-md bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
                    >
                      Continue as Student
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      Switch Account
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Primary Google Sign-In CTA */}
        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={onSignInGoogle}
            disabled={isSigningIn}
            className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-200 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>
              {isSigningIn
                ? 'Signing in with Google...'
                : isAdminTab
                ? 'Sign in with Google (Admin)'
                : 'Continue with Google'}
            </span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="grow border-t border-white/10" />
            <span className="mx-3 shrink-0 text-xs text-slate-500">or</span>
            <div className="grow border-t border-white/10" />
          </div>

          <button
            type="button"
            onClick={onContinueAsGuest}
            className="w-full rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.07] hover:text-white cursor-pointer"
          >
            Continue as Guest Learner
          </button>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-slate-500">
          Google Sign-In secures your cloud snippet library and role permissions. Guest mode keeps
          recent explanations locally in your browser.
        </p>
      </div>
    </div>
  );
};
