import type { ReactNode } from "react";

export function PageHeader({ title, lede, meta }: { title: string; lede: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted">{lede}</p>
      </div>
      {meta && <div className="text-right text-xs text-muted">{meta}</div>}
    </div>
  );
}
