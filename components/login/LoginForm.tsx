import React, { useId, useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { loginSchema } from '../../lib/validations';
import { AUTH_NOTICE_KEY, LOGIN_COPY } from './loginContent';
import { CheckCircle2 } from 'lucide-react';

export type LoginField = 'email' | 'password';

interface LoginFormProps {
  email: string;
  password: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isLoading: boolean;
  error: string | null;
  showPassword: boolean;
  onTogglePassword: () => void;
  focusedField: LoginField | null;
  onFocusField: (field: LoginField | null) => void;
}

// Presentational only: the real validation and authentication stay in AdminLogin.
// Inline hints reuse the project's own loginSchema so the rules are identical.
const fieldMessage = (field: LoginField, email: string, password: string): string | undefined => {
  const probe = field === 'email'
    ? loginSchema.safeParse({ email, password: 'placeholder-ok' })
    : loginSchema.safeParse({ email: 'ok@example.com', password });
  return probe.success ? undefined : probe.error?.errors?.[0]?.message;
};

const LoginForm: React.FC<LoginFormProps> = ({
  email, password, onEmailChange, onPasswordChange, onSubmit, isLoading, error,
  showPassword, onTogglePassword, focusedField, onFocusField,
}) => {
  const uid = useId();
  const [touched, setTouched] = useState<Record<LoginField, boolean>>({ email: false, password: false });
  // one-time message left by another screen (e.g. "Password updated")
  const [notice] = useState<string | null>(() => {
    try { const m = sessionStorage.getItem(AUTH_NOTICE_KEY); sessionStorage.removeItem(AUTH_NOTICE_KEY); return m; } catch { return null; }
  });
  const emailId = `${uid}-email`;
  const passwordId = `${uid}-password`;

  const emailMsg = touched.email ? fieldMessage('email', email, password) : undefined;
  const passwordMsg = touched.password ? fieldMessage('password', email, password) : undefined;

  const blur = (field: LoginField) => {
    setTouched((t) => ({ ...t, [field]: true }));
    onFocusField(null);
  };

  return (
    <form
      noValidate
      aria-busy={isLoading}
      onSubmit={(e) => {
        setTouched({ email: true, password: true });
        onSubmit(e);
      }}
    >
      {notice && !error && (
        <div className="wl-ok" role="status"><CheckCircle2 size={18} aria-hidden="true" /><span>{notice}</span></div>
      )}
      {error && (
        <div className="wl-alert" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="wl-field">
        <label className="wl-label" htmlFor={emailId}>{LOGIN_COPY.emailLabel}</label>
        <div className="wl-control" data-focused={focusedField === 'email' || undefined}>
          <Mail className="wl-icon" size={18} aria-hidden="true" />
          <input
            id={emailId}
            className="wl-input"
            type="email"
            inputMode="email"
            name="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={LOGIN_COPY.emailPlaceholder}
            value={email}
            disabled={isLoading}
            aria-invalid={emailMsg ? true : undefined}
            aria-describedby={emailMsg ? `${emailId}-hint` : undefined}
            onChange={(e) => onEmailChange(e.target.value)}
            onFocus={() => onFocusField('email')}
            onBlur={() => blur('email')}
          />
        </div>
        {emailMsg && <p className="wl-hint" id={`${emailId}-hint`}>{emailMsg}</p>}
      </div>

      <div className="wl-field">
        <label className="wl-label" htmlFor={passwordId}>{LOGIN_COPY.passwordLabel}</label>
        <div className="wl-control" data-focused={focusedField === 'password' || undefined}>
          <Lock className="wl-icon" size={18} aria-hidden="true" />
          <input
            id={passwordId}
            className="wl-input has-toggle"
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete="current-password"
            placeholder="••••••••••••"
            value={password}
            disabled={isLoading}
            aria-invalid={passwordMsg ? true : undefined}
            aria-describedby={passwordMsg ? `${passwordId}-hint` : undefined}
            onChange={(e) => onPasswordChange(e.target.value)}
            onFocus={() => onFocusField('password')}
            onBlur={() => blur('password')}
          />
          <button
            type="button"
            className="wl-toggle"
            onClick={onTogglePassword}
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
        {passwordMsg && <p className="wl-hint" id={`${passwordId}-hint`}>{passwordMsg}</p>}
        <div className="wl-forgot"><a className="wl-link" href="#/forgot-password">Forgot password?</a></div>
      </div>

      <button type="submit" className="wl-submit" disabled={isLoading}>
        {isLoading ? (
          <>
            <Loader2 className="wl-spin" size={20} aria-hidden="true" />
            <span>{LOGIN_COPY.submitting}</span>
          </>
        ) : (
          <>
            <span>{LOGIN_COPY.submit}</span>
            <ArrowRight className="arrow" size={20} aria-hidden="true" />
          </>
        )}
      </button>
    </form>
  );
};

export default LoginForm;
