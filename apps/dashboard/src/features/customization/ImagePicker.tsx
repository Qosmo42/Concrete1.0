/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useId, useRef, useState } from "react";
import { ImageUp, Trash2 } from "lucide-react";
import { Button } from "@openmodmail/ui";
import { uploadFile } from "../../api/tickets";
import { errorMessage } from "../../components/QueryState";
import { ALLOWED_IMAGE_TYPES, validateImage } from "./branding";
import styles from "../../components/shared.module.css";

/** Pick, upload and preview an image. `value` is the uploaded URL (or null). */
export function ImagePicker({
  label,
  hint,
  value,
  onChange,
  disabled,
  shape = "square",
}: {
  label: string;
  hint: string;
  value: string | null;
  onChange: (url: string | null) => void;
  disabled?: boolean;
  shape?: "square" | "wide";
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const problem = validateImage(file);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      onChange((await uploadFile(file)).url);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className={styles.form}>
      <span className="text-sm" style={{ fontWeight: "var(--weight-medium)" }} id={`${id}-label`}>
        {label}
      </span>
      <div
        style={{
          width: shape === "wide" ? "100%" : 96,
          maxWidth: 420,
          aspectRatio: shape === "wide" ? "3 / 1" : "1 / 1",
          border: "1px dashed var(--border-strong)",
          borderRadius: "var(--radius-md)",
          background: "var(--bg-tertiary)",
          display: "grid",
          placeItems: "center",
          overflow: "hidden",
        }}
      >
        {value ? (
          <img
            src={value}
            alt={`${label} preview`}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          <ImageUp size={22} aria-hidden="true" style={{ color: "var(--text-muted)" }} />
        )}
      </div>
      <input
        ref={input}
        id={id}
        type="file"
        hidden
        accept={ALLOWED_IMAGE_TYPES.join(",")}
        aria-labelledby={`${id}-label`}
        disabled={disabled}
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      <div className={styles.rowActions} style={{ justifyContent: "flex-start" }}>
        <Button
          variant="secondary"
          loading={busy}
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          {value ? "Replace" : "Upload"}
        </Button>
        {value && (
          <Button
            variant="ghost"
            leftIcon={<Trash2 size={14} />}
            disabled={disabled || busy}
            onClick={() => onChange(null)}
          >
            Remove
          </Button>
        )}
      </div>
      <span className="text-sm" style={{ color: "var(--text-secondary)" }}>
        {hint}
      </span>
      {error && (
        <p role="alert" className="text-sm" style={{ color: "var(--danger)", margin: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}
