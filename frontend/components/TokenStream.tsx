import type { TokenInfo } from "@/lib/types";

// Each generated token as a chip. Colour = how confident the model was
// (probability it assigned to the token it actually sampled).
function chipColor(prob: number, special: boolean) {
  if (special) return "bg-violet-100 text-violet-800 border-violet-200";
  if (prob >= 0.9) return "bg-emerald-50 text-emerald-900 border-emerald-200";
  if (prob >= 0.6) return "bg-sky-50 text-sky-900 border-sky-200";
  if (prob >= 0.3) return "bg-amber-50 text-amber-900 border-amber-200";
  return "bg-rose-50 text-rose-900 border-rose-200";
}

export default function TokenStream({ tokens }: { tokens: TokenInfo[] }) {
  return (
    <div className="flex flex-wrap gap-1 font-mono text-[11px] leading-5">
      {tokens.map((t, i) => {
        const special = /^<\|.*\|>$/.test(t.text);
        return (
          <span
            key={i}
            title={`id ${t.id} · p=${t.prob.toFixed(3)}`}
            className={`rounded border px-1 whitespace-pre ${chipColor(t.prob, special)}`}
          >
            {t.text.replace(/ /g, "·").replace(/\n/g, "↵")}
          </span>
        );
      })}
    </div>
  );
}

export function TokenLegend() {
  const items: [string, string][] = [
    ["p ≥ 0.9", "bg-emerald-50 border-emerald-200"],
    ["≥ 0.6", "bg-sky-50 border-sky-200"],
    ["≥ 0.3", "bg-amber-50 border-amber-200"],
    ["< 0.3", "bg-rose-50 border-rose-200"],
    ["special", "bg-violet-100 border-violet-200"],
  ];
  return (
    <div className="flex flex-wrap gap-2 text-[11px] text-slate-500">
      {items.map(([label, cls]) => (
        <span key={label} className="flex items-center gap-1">
          <span className={`inline-block h-3 w-3 rounded border ${cls}`} />
          {label}
        </span>
      ))}
      <span>· = space</span>
    </div>
  );
}
