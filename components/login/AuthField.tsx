import React, { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface AuthFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  label: string;
  icon: React.ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  error?: string | null;
  /** adds the show/hide toggle and switches the input type */
  password?: boolean;
  hint?: React.ReactNode;
}

const AuthField: React.FC<AuthFieldProps> = ({ label, icon, value, onValueChange, error, password, hint, className, ...rest }) => {
  const uid = useId();
  const [shown, setShown] = useState(false);
  const describedBy = error ? `${uid}-err` : hint ? `${uid}-hint` : undefined;
  return (
    <div className="wl-field">
      <label className="wl-label" htmlFor={uid}>{label}</label>
      <div className="wl-control">
        <span className="wl-icon" aria-hidden="true">{icon}</span>
        <input
          {...rest}
          id={uid}
          className={`wl-input${password ? ' has-toggle' : ''}${className ? ` ${className}` : ''}`}
          type={password ? (shown ? 'text' : 'password') : rest.type}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
        />
        {password && (
          <button type="button" className="wl-toggle" aria-pressed={shown} aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown((s) => !s)}>
            {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        )}
      </div>
      {error ? <p className="wl-hint" id={`${uid}-err`} role="alert">{error}</p> : hint ? <div className="wl-hint-neutral" id={`${uid}-hint`}>{hint}</div> : null}
    </div>
  );
};

export default AuthField;
