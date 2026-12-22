// app/components/ui/otp-input.tsx
"use client";

import * as React from "react";
import { cn } from "@/app/lib/utils";

export interface OtpInputProps {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: boolean;
  autoFocus?: boolean;
  onComplete?: (value: string) => void;
}

export function OtpInput({
  length = 6,
  value,
  onChange,
  disabled = false,
  error = false,
  autoFocus = true,
  onComplete,
}: OtpInputProps) {
  const refs = React.useRef<Array<HTMLInputElement | null>>([]);

  const digits = React.useMemo(() => {
    const arr = value.split("").slice(0, length);
    while (arr.length < length) arr.push("");
    return arr;
  }, [value, length]);

  const focusAt = (i: number) => refs.current[i]?.focus();

  const setDigit = (i: number, d: string) => {
    const next = digits.slice();
    next[i] = d;
    const joined = next.join("").replace(/\D/g, "");
    onChange(joined);
    if (joined.length === length) onComplete?.(joined);
  };

  const handleChange = (i: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "");
    if (!raw) {
      setDigit(i, "");
      return;
    }
    // چسباندن چند رقم (مثلاً paste)
    const chars = raw.split("");
    const next = digits.slice();
    let cursor = i;
    for (const c of chars) {
      if (cursor >= length) break;
      next[cursor] = c;
      cursor++;
    }
    const joined = next.join("").replace(/\D/g, "");
    onChange(joined);
    focusAt(Math.min(cursor, length - 1));
    if (joined.length === length) onComplete?.(joined);
  };

  const handleKeyDown = (
    i: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === "Backspace") {
      if (digits[i]) {
        setDigit(i, "");
      } else if (i > 0) {
        focusAt(i - 1);
        setDigit(i - 1, "");
      }
      e.preventDefault();
    } else if (e.key === "ArrowLeft") {
      focusAt(Math.min(i + 1, length - 1));
    } else if (e.key === "ArrowRight") {
      focusAt(Math.max(i - 1, 0));
    }
  };

  return (
    <div dir="ltr" className="flex items-center justify-center gap-2">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={d}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          className={cn(
            "size-12 sm:size-14 rounded-lg border text-center text-xl font-bold",
            "bg-surface text-ink-900 transition-all",
            "focus:outline-none focus:ring-2 focus:ring-brand-400/40 focus:border-brand-500",
            "disabled:bg-ink-100 disabled:cursor-not-allowed",
            error
              ? "border-danger focus:border-danger focus:ring-danger/30"
              : "border-ink-200",
          )}
        />
      ))}
    </div>
  );
}
