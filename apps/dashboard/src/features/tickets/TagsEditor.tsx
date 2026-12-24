/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { Badge, IconButton, Input } from "@openmodmail/ui";
import styles from "./Details.module.css";

const MAX_TAGS = 20;
const MAX_LEN = 30;

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/\s+/g, "-").toLowerCase().slice(0, MAX_LEN);
}

export function TagsEditor({
  tags,
  editable,
  saving,
  onChange,
}: {
  tags: string[];
  editable: boolean;
  saving: boolean;
  onChange: (tags: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = normalizeTag(draft);
    setDraft("");
    if (!t || tags.includes(t) || tags.length >= MAX_TAGS) return;
    onChange([...tags, t]);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add();
    } else if (e.key === "Backspace" && !draft && tags.length > 0 && editable)
      onChange(tags.slice(0, -1));
  };
  return (
    <div className={styles.tags}>
      <ul role="list" className={styles.tagList} aria-label="Tags">
        {tags.length === 0 && <li className="text-muted text-sm">No tags</li>}
        {tags.map((t) => (
          <li key={t}>
            <Badge tone="neutral">
              {t}
              {editable && (
                <IconButton
                  label={`Remove tag ${t}`}
                  size="sm"
                  icon={<X />}
                  disabled={saving}
                  onClick={() => onChange(tags.filter((x) => x !== t))}
                  className={styles.tagX}
                />
              )}
            </Badge>
          </li>
        ))}
      </ul>
      {editable && (
        <Input
          size="sm"
          aria-label="Add a tag"
          placeholder="Add tag, press Enter"
          value={draft}
          maxLength={MAX_LEN}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={add}
          disabled={saving}
        />
      )}
    </div>
  );
}
