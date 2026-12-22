"use client";
import { motion } from "motion/react";
import { useStore } from "./store";

/**
 * The bloom: one petal per part of your life. It grows as you answer, and on the
 * results page petal length shows how well each habit is doing (from your answers only).
 */
export function Bloom({ petals, active, onPick, label }: {
  petals: { id: string; label: string; level: 0 | 1 | 2 | 3 }[];
  active?: string; onPick?: (id: string) => void; label: string;
}) {
  const { theme } = useStore();
  const bars = theme.presentationPreference === "structured";
  return (
    <svg viewBox="-110 -110 220 220" className="bloom" role="img" aria-label={label}>
      {[40, 66, 92].map((r) => <circle key={r} r={r} fill="none" stroke="var(--line)" strokeWidth=".7" strokeDasharray="2 4" />)}
      {petals.map((p, i) => {
        const len = [26, 48, 72, 96][p.level], w = bars ? 11 : 25, on = active === p.id;
        const d = bars ? `M${-w / 2} -10H${w / 2}V${-len}H${-w / 2}Z` : `M0 -6C${-w} ${-len * 0.4} ${-w * 0.95} ${-len * 0.86} 0 ${-len}C${w * 0.95} ${-len * 0.86} ${w} ${-len * 0.4} 0 -6Z`;
        return (
          <g key={p.id} transform={`rotate(${(360 / petals.length) * i})`} onClick={onPick ? () => onPick(p.id) : undefined} style={{ cursor: onPick ? "pointer" : undefined }}>
            <motion.path d={d} initial={{ scale: 0 }} animate={{ scale: 1, d }} style={{ originX: "0px", originY: "0px", transformBox: "view-box" as never }}
              transition={{ type: "spring", stiffness: 90, damping: 15, delay: i * 0.05 }}
              fill={on ? "var(--ink)" : ["var(--line)", "var(--blush)", "var(--leaf)", "var(--pop)"][p.level]} stroke="var(--bg)" strokeWidth="2" />
          </g>
        );
      })}
      <circle r="9" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" />
    </svg>
  );
}
