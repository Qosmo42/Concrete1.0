/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, useToast } from "@openmodmail/ui";
import styles from "./shared.module.css";

/** A read-only value with a copy button (clipboard failures surface as a toast). */
export function CopyField({ value, label }: { value: string; label: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn’t copy. Select the text and copy it manually.");
    }
  };
  return (
    <div className={styles.copyRow}>
      <code className={styles.inlineCode} aria-label={label} tabIndex={0}>
        {value}
      </code>
      <Button
        variant="secondary"
        leftIcon={copied ? <Check size={14} /> : <Copy size={14} />}
        onClick={() => void copy()}
        aria-label={`Copy ${label}`}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
