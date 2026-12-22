import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { flushSync } from "react-dom";
import {
  BadgePlus, BookOpen, CircleDot, Eye, GitFork, Hand, Hexagon, Layers, Link2, ListFilter, Repeat2, ScanLine,
  Split, SquarePen, Text, Timer, Users, X, type LucideIcon,
} from "lucide-react";
import type { Kind, Project } from "../domain/model";

export const symbols: Record<Kind, LucideIcon> = {
  effect: BadgePlus, select: ListFilter, record: ScanLine, repeat: Repeat2, count: Users, branch: GitFork,
  object: Hexagon, area: CircleDot, contact: Split, input: Hand, status: Layers, vision: Eye, read: Link2,
  reuse: Timer, see: BookOpen, text: Text,
};
export const dutyCode = (p: Project) => (p.duty || "本地").toUpperCase();

// 同步完成视图切换和聚焦，避免下一帧才抢走作者已移入其他字段的光标。
export function focusAfterUpdate(id: string, change: () => void, selectText = false) {
  flushSync(change);
  const field = document.getElementById(id);
  if (!field) return;
  field.focus({ preventScroll: true });
  if (selectText && field instanceof HTMLInputElement) field.select();
  field.scrollIntoView({ block: "nearest" });
}

export function IconButton({ label, icon: Icon, className = "", ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon }) {
  return <button type="button" title={label} aria-label={label} className={"icon " + className} {...props}><Icon /></button>;
}

export function Modal({ title, close, children, large, mark: Mark = SquarePen, className = "" }: {
  title: string; close: () => void; children: ReactNode; large?: boolean; mark?: LucideIcon; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dlg = ref.current!;
    dlg.showModal();
    dlg.querySelector<HTMLElement>("[data-focus]")?.focus();
    return () => dlg.close();
  }, []);
  return <dialog ref={ref} className={(large ? "large " : "") + className} aria-label={title}
    onCancel={e => { e.preventDefault(); e.stopPropagation(); close(); }}
    onClick={e => { if (e.target === ref.current) close(); }}>
    <div className="dialog-box">
      <header><Mark /><h2>{title}</h2><IconButton label="关闭" icon={X} onClick={close} /></header>
      {children}
    </div>
  </dialog>;
}

export function Source({ text }: { text: string }) {
  return <div className="source">{text.split("\n").map((line, i) => {
    if (/^https?:\/\/[^\s]+$/.test(line) && URL.canParse(line)) {
      const url = new URL(line);
      if (!url.username && !url.password) return <div key={i}><a href={url.href} target="_blank" rel="noopener noreferrer">{line}</a></div>;
    }
    return <div key={i}>{line}</div>;
  })}</div>;
}

export function Logo() {
  return <svg className="logo" viewBox="0 0 40 40" aria-hidden="true" fill="none">
    <path fill="#c1adff" d="m20 1 7 12-7 11-7-11zM3 10l10 8 7 11 7-11 10-8-5 16-12 12L8 26z"/>
    <path fill="#8163f4" d="M3 10l17 19v9L8 26zm34 0L20 38v-9zM20 1v23l7-11z"/>
    <path fill="#f0eaff" d="m20 1-7 12 7-3 7 3zM3 10l10 8 7 11z"/>
  </svg>;
}
