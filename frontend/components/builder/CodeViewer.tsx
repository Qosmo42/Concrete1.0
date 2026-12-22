"use client";

import { useState } from "react";
import CopyButton from "./CopyButton";

// Long files start collapsed so a step page stays scannable.
const COLLAPSE_AFTER = 40;

export default function CodeViewer({ html, code, lines }: { html: string; code: string; lines: number }) {
  const [open, setOpen] = useState(lines <= COLLAPSE_AFTER);
  return (
    <div className="relative">
      <div className="absolute right-2 top-2 z-10">
        <CopyButton text={code} label="Copy code" />
      </div>
      <div
        className={`builder-code overflow-x-auto text-[12.5px] ${open ? "" : "max-h-[22rem] overflow-y-hidden"}`}
        // Highlighted by shiki on the server from our own project files.
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {!open && (
        <div className="absolute inset-x-0 bottom-0 flex h-24 items-end justify-center bg-gradient-to-t from-white via-white/90 to-transparent pb-3">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:border-slate-900"
          >
            Show all {lines} lines
          </button>
        </div>
      )}
      {open && lines > COLLAPSE_AFTER && (
        <div className="border-t border-slate-100 py-2 text-center">
          <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-500 hover:text-slate-900">
            Collapse
          </button>
        </div>
      )}
    </div>
  );
}
