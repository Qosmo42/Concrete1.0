"use client";

import { useId } from "react";

interface Props {
  value: string;
  error?: string;
  note?: string;
  busy?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

export default function AccessCodeForm({
  value,
  error,
  note,
  busy,
  disabled,
  onChange,
  onSubmit,
}: Props) {
  const inputId = useId();

  return (
    <form
      className="access-code"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor={inputId}>Kode akses</label>
      <div className="access-code-row">
        <input
          id={inputId}
          name="access-code"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={32}
          placeholder="8 karakter hex"
          value={value}
          disabled={busy || disabled}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="submit" className="btn" disabled={busy || disabled}>
          Gunakan kode
        </button>
      </div>
      {error && (
        <p className="access-code-error" role="alert">
          {error}
        </p>
      )}
      {note && <p className="access-code-note">{note}</p>}
    </form>
  );
}
