"use client";

import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import type { Content } from "@/lib/content";

export type SectionProps = {
  content: Content;
  onSaved: (content: Content) => void;
};

type SaveStatus = "idle" | "saving" | "saved" | { error: string };

export function useSave(onSaved: (content: Content) => void) {
  const [status, setStatus] = useState<SaveStatus>("idle");

  /** Mengirim perubahan ke API; mengembalikan isi terbaru, atau null bila gagal. */
  const save = async (path: string, init: RequestInit): Promise<Content | null> => {
    setStatus("saving");
    const response = await fetch(path, init).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (!response?.ok || !body) {
      const error = response?.status === 401 ? "Sesi berakhir. Muat ulang halaman untuk masuk lagi." : body?.error;
      setStatus({ error: error ?? "Server tidak bisa dihubungi. Coba lagi." });
      return null;
    }
    onSaved(body);
    setStatus("saved");
    return body;
  };

  return { status, setStatus, save };
}

export const patchContent = (changes: object): [string, RequestInit] => [
  "/api/content",
  { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) },
];

/** Melapor ke menu: 1 saat sebuah formulir punya perubahan, -1 saat sudah disimpan. */
export const DirtyContext = createContext<(change: 1 | -1) => void>(() => {});

export function SaveBar({ status, dirty, label = "Simpan" }: { status: SaveStatus; dirty: boolean; label?: string }) {
  const reportDirty = useContext(DirtyContext);

  // Browser bertanya dulu sebelum tab ditutup selama masih ada perubahan yang belum disimpan.
  useEffect(() => {
    if (!dirty) return;
    const confirmLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    reportDirty(1);
    window.addEventListener("beforeunload", confirmLeave);
    return () => {
      reportDirty(-1);
      window.removeEventListener("beforeunload", confirmLeave);
    };
  }, [dirty, reportDirty]);

  const state = typeof status === "object" ? "error" : dirty ? "dirty" : status;

  return (
    <div className="admin-save-bar" data-state={state}>
      <span role="status">
        {typeof status === "object" && status.error}
        {state === "dirty" && status !== "saving" && "Ada perubahan yang belum disimpan"}
        {state === "saved" && "Tersimpan ✓"}
      </span>
      <button type="submit" className="admin-save" disabled={!dirty || status === "saving"}>
        {status === "saving" ? "Menyimpan…" : label}
      </button>
    </div>
  );
}

const ICON_PATHS = {
  up: "M8 13V3M3.5 7.5 8 3l4.5 4.5",
  remove: "m4 4 8 8M12 4l-8 8",
};

export function IconButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: keyof typeof ICON_PATHS;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`admin-icon-button ${icon}`} aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <path d={ICON_PATHS[icon]} />
      </svg>
    </button>
  );
}

type WithPreviewProps = {
  preview: ReactNode;
  /** Pratinjau selebar halaman di atas formulir, dan bisa diklik. */
  wide?: boolean;
  children: ReactNode;
};

/** Formulir dengan tampilan hasilnya, dari isian yang belum disimpan. */
export function WithPreview({ preview, wide = false, children }: WithPreviewProps) {
  const panel = (
    <aside className="admin-preview" aria-label="Pratinjau">
      <p className="admin-preview-bar">Pratinjau di web</p>
      <div className="admin-preview-page">
        <div inert={!wide}>{preview}</div>
      </div>
    </aside>
  );
  return (
    <div className={wide ? "admin-wide" : "admin-split"}>
      {wide && panel}
      <div>{children}</div>
      {!wide && panel}
    </div>
  );
}

/** Satu baris formulir. Isian di dalamnya memakai `id` yang sama, kecuali `group` diisi karena isiannya lebih dari satu. */
export function Field({
  id,
  label,
  hint,
  group,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  group?: "group" | "radiogroup";
  children: ReactNode;
}) {
  return (
    <div className="admin-field" role={group} aria-labelledby={group && `${id}-label`}>
      {group ? (
        <span id={`${id}-label`} className="admin-label">{label}</span>
      ) : (
        <label htmlFor={id} className="admin-label">{label}</label>
      )}
      <div className="admin-control">{children}</div>
      {hint && <p id={`${id}-hint`} className="admin-hint">{hint}</p>}
    </div>
  );
}

export function TextField({
  label,
  hint,
  value,
  max,
  multiline,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  max: number;
  multiline?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const props = {
    id,
    value,
    maxLength: max,
    required: true,
    "aria-describedby": hint && `${id}-hint`,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return (
    <Field id={id} label={label} hint={hint}>
      {multiline ? <textarea rows={4} {...props} /> : <input type="text" {...props} />}
      <span className="admin-count" data-near-limit={value.length >= max * 0.9 || undefined}>{value.length}/{max}</span>
    </Field>
  );
}

export function ChoiceField<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: { value: T; content: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} group="radiogroup">
      <div className="admin-choices">
        {options.map((option) => (
          <label key={option.value} className="admin-choice">
            <input type="radio" name={id} checked={option.value === value} onChange={() => onChange(option.value)} />
            {option.content}
          </label>
        ))}
      </div>
    </Field>
  );
}

export function ListField({
  label,
  items,
  min,
  max,
  maxLength,
  onChange,
}: {
  label: string;
  items: string[];
  min: number;
  max: number;
  maxLength: number;
  onChange: (items: string[]) => void;
}) {
  return (
    <Field id={useId()} label={label} hint={`${min}–${max} teks.`} group="group">
      <div className="admin-list">
        {items.map((item, index) => (
          <div key={index} className="admin-list-row">
            <input
              type="text"
              aria-label={`${label} ${index + 1}`}
              value={item}
              maxLength={maxLength}
              required
              onChange={(e) => onChange(items.with(index, e.target.value))}
            />
            <IconButton
              icon="remove"
              label={`Hapus ${label} ${index + 1}`}
              disabled={items.length <= min}
              onClick={() => onChange(items.toSpliced(index, 1))}
            />
          </div>
        ))}
        <button type="button" className="admin-plain" disabled={items.length >= max} onClick={() => onChange([...items, ""])}>
          + Tambah
        </button>
      </div>
    </Field>
  );
}

export const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
