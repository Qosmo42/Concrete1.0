/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { Input } from "@openmodmail/ui";
import styles from "./Topbar.module.css";

/** Submitting navigates to /tickets?q=... ("/" focuses it from anywhere). */
export function GlobalSearch() {
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable);
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = value.trim();
    navigate(q ? `/tickets?q=${encodeURIComponent(q)}` : "/tickets");
  };

  return (
    <form role="search" className={styles.search} onSubmit={submit}>
      <Input
        ref={input}
        type="search"
        size="sm"
        leftIcon={<Search size={14} />}
        placeholder="Search threads…  ( / )"
        aria-label="Search threads"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
    </form>
  );
}
