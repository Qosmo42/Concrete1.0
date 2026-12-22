import type { ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import type { Decision, Reason } from "@/lib/api";

export { Button } from "@astryxdesign/core/Button";

/** ok/bad = status, review = a person (amber), cool = an instrument, neutral = no meaning. */
export type Tone = "ok" | "review" | "bad" | "cool" | "neutral";

const CHIP: Record<Tone, string> = {
  ok: "border-ok/40 bg-ok-soft text-ok",
  review: "border-accent/45 bg-accent-soft text-accent",
  bad: "border-bad/45 bg-bad-soft text-bad",
  cool: "border-cool/40 bg-cool-soft text-cool",
  neutral: "border-rule-2 bg-paper-3 text-ink-2",
};

/** A chip carries state only. */
export function Chip({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-[4px] border px-1.5 py-px text-[13px] font-medium leading-5 ${CHIP[tone]} ${className}`}>
      {children}
    </span>
  );
}

export const DECISION_TONE: Record<Decision, Tone> = { approve: "ok", review: "review", block: "bad" };
const DECISION_TEXT: Record<Decision, string> = { approve: "Approve", review: "Review", block: "Block" };
export const DecisionChip = ({ d }: { d: Decision }) => <Chip tone={DECISION_TONE[d]}>{DECISION_TEXT[d]}</Chip>;

/** One measured value with its label and what it means. Lives inside a `.panels` band. */
export function Reading({ label, value, context, tone, large = false }:
  { label: string; value: ReactNode; context?: ReactNode; tone?: "ok" | "bad" | "review"; large?: boolean }) {
  const color = tone === "bad" ? "text-bad" : tone === "ok" ? "text-ok" : tone === "review" ? "text-accent" : "text-ink";
  return (
    <div className={`flex min-w-0 flex-col justify-between gap-3 ${large ? "p-5 sm:p-6" : "p-4 sm:p-5"}`}>
      <span className="label">{label}</span>
      <span className={`reading truncate ${large ? "text-[clamp(2.75rem,6vw,5.25rem)]" : "text-[1.5rem] sm:text-[1.75rem]"} ${color}`}>{value}</span>
      {context && <span className="text-sm leading-5 text-muted">{context}</span>}
    </div>
  );
}

export function Panel({ title, right, children, className = "", bodyClass = "p-5" }:
  { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={`flex min-w-0 flex-col overflow-hidden rounded-card border border-rule glass ${className}`}>
      {(title || right) && (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-2.5">
          <h2 className="text-base font-medium tracking-[-0.01em]">{title}</h2>
          {right}
        </header>
      )}
      <div className={`min-h-0 flex-1 ${bodyClass}`}>{children}</div>
    </section>
  );
}

const BAR: Record<Decision, string> = { approve: "bg-ok/70", review: "bg-accent", block: "bg-bad" };
export function RiskBar({ value, d, width = 96 }: { value: number; d: Decision; width?: number }) {
  return (
    <span className="inline-block h-1 overflow-hidden rounded-full bg-rule" style={{ width }}>
      <span className={`block h-full origin-left rounded-full ${BAR[d]}`} style={{ transform: `scaleX(${Math.max(0.03, value)})` }} />
    </span>
  );
}

/** A reason code: plain words, its SHAP push in log-odds, and a bar to compare. */
export function ReasonRow({ r, max }: { r: Reason; max: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start justify-between gap-4">
        <span className="text-[15px] leading-6 text-ink">{r.text}</span>
        <span className="measured shrink-0 text-sm leading-6 text-bad">+{r.impact.toFixed(2)}</span>
      </div>
      <span className="block h-1 overflow-hidden rounded-full bg-rule">
        <span className="block h-full origin-left rounded-full bg-bad/80" style={{ transform: `scaleX(${Math.min(1, r.impact / max)})` }} />
      </span>
    </div>
  );
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="on-stream flex min-w-0 flex-col gap-2">
        <h1 className="text-[clamp(2.25rem,4.4vw,3.5rem)] font-medium leading-[1.02] tracking-[-0.035em]">{title}</h1>
        <p className="max-w-[62ch] text-[1.0625rem] leading-7 text-ink-2/85">{subtitle}</p>
      </div>
      {right && <div className="flex flex-wrap items-center gap-3">{right}</div>}
    </div>
  );
}

/** The API sleeps on Render's free tier; say so plainly and keep retrying. */
export function Offline({ what = "the Argus API" }: { what?: string }) {
  return (
    <Banner status="warning" collapsible={false} title={`Can't reach ${what} yet`}
      description="The free server sleeps when nobody is watching and takes about a minute to wake. This page keeps retrying on its own." />
  );
}

/** A skeleton line in the shape of what is coming. */
export const Skeleton = ({ className = "" }: { className?: string }) => (
  <span aria-hidden className={`block animate-pulse rounded bg-rule/60 ${className}`} />
);
