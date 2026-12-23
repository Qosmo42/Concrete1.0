import { cx } from "./ui";
import { methodColor } from "../lib/format";

export function MethodBadge({ method, size = "md" }: { method: string; size?: "sm" | "md" }) {
  const upper = (method || "GET").toUpperCase();
  const color = methodColor(upper);
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-md border font-mono font-bold tracking-wide uppercase",
        size === "sm" ? "h-5 min-w-[42px] px-1.5 text-[10px]" : "h-6 min-w-[52px] px-2 text-[11px]",
      )}
      style={{ color, borderColor: `${color}55`, backgroundColor: `${color}14` }}
    >
      {upper}
    </span>
  );
}

export function StatusPill({ code, className }: { code: number | null | undefined; className?: string }) {
  const tone =
    code === null || code === undefined
      ? "border-ink-600 bg-ink-800 text-mist-400"
      : code >= 200 && code < 300
        ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
        : code >= 300 && code < 400
          ? "border-sky-400/30 bg-sky-400/10 text-sky-300"
          : code >= 400 && code < 500
            ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
            : "border-rose-500/30 bg-rose-500/10 text-rose-300";
  return (
    <span className={cx("inline-flex h-6 items-center rounded-md border px-2 font-mono text-[11.5px] font-semibold", tone, className)}>
      {code === null || code === undefined ? "ERR" : code}
    </span>
  );
}
