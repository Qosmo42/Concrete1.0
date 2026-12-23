/* Illustrative, fictional screens used across the home page. All data is sample data. */
import { Bag, Search, ArrowRight } from "./icons";

export function ProductArt({ kind, className = "" }: { kind: string; className?: string }) {
  // Simple authored product drawings, one stroke family.
  const common = { fill: "none", stroke: "#101826", strokeWidth: 2.2, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <svg viewBox="0 0 80 80" className={className} aria-hidden>
      {kind === "candle" && (
        <>
          <rect x="22" y="30" width="36" height="38" rx="6" {...common} fill="#f6c98d" />
          <path d="M22 40h36" {...common} />
          <path d="M40 30v-7" {...common} />
          <path d="M40 12c4 5 4 8 0 11-4-3-4-6 0-11Z" {...common} fill="#ffb04a" />
        </>
      )}
      {kind === "mug" && (
        <>
          <path d="M18 26h36v30a10 10 0 0 1-10 10H28a10 10 0 0 1-10-10V26Z" {...common} fill="#cfe6ff" />
          <path d="M54 34h5a8 8 0 0 1 0 16h-5" {...common} />
          <path d="M30 16c0 4 4 4 4 8M40 14c0 4 4 4 4 8" {...common} />
        </>
      )}
      {kind === "bag" && (
        <>
          <path d="M16 30h48l-5 36H21l-5-36Z" {...common} fill="#d9ecd2" />
          <path d="M30 30c0-12 20-12 20 0" {...common} />
        </>
      )}
      {kind === "shirt" && (
        <path d="M28 14 16 22l6 12 6-3v35h24V31l6 3 6-12-12-8c-2 5-6 7-10 7s-8-2-10-7Z" {...common} fill="#e3d8ff" />
      )}
      {kind === "tote" && (
        <>
          <rect x="18" y="30" width="44" height="36" rx="4" {...common} fill="#fde3c9" />
          <path d="M30 30V22a10 10 0 0 1 20 0v8" {...common} />
        </>
      )}
      {kind === "box" && (
        <>
          <path d="M14 30 40 18l26 12v28L40 70 14 58V30Z" {...common} fill="#f3e2f7" />
          <path d="M14 30l26 12 26-12M40 42v28" {...common} />
        </>
      )}
      {kind === "bottle" && (
        <>
          <rect x="30" y="10" width="20" height="10" rx="3" {...common} fill="#ffd0e2" />
          <path d="M26 28a6 6 0 0 1 6-8h16a6 6 0 0 1 6 8v34a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V28Z" {...common} fill="#ffe7f0" />
          <path d="M26 40h28" {...common} />
        </>
      )}
      {kind === "pizza" && (
        <>
          <circle cx="40" cy="42" r="28" {...common} fill="#f2c27f" />
          <circle cx="40" cy="42" r="21" {...common} fill="#e8754f" />
          <circle cx="32" cy="36" r="3.5" {...common} fill="#fff4d6" />
          <circle cx="47" cy="40" r="3.5" {...common} fill="#fff4d6" />
          <circle cx="38" cy="50" r="3.5" {...common} fill="#fff4d6" />
        </>
      )}
    </svg>
  );
}

export function Storefront({
  brand = "willow & wick",
  headline = "Made for little moments.",
  items = [
    ["candle", "Amber candle", "£12.99"],
    ["mug", "Studio mug", "£14.99"],
    ["bag", "Market basket", "£19.99"],
  ],
}: {
  brand?: string;
  headline?: string;
  items?: string[][];
}) {
  return (
    <div className="flex h-full flex-col bg-[#fbfaf7] p-4">
      <div className="flex items-center justify-between">
        <span className="font-display text-lg font-bold tracking-tight">{brand}</span>
        <span className="flex gap-2 text-ink-3">
          <Search size={16} />
          <Bag size={16} />
        </span>
      </div>
      <p className="mt-6 font-display text-[1.7rem] font-bold leading-[1.02] tracking-tight">{headline}</p>
      <p className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-link">
        Explore the collection <ArrowRight size={14} />
      </p>
      <div className="mt-auto grid grid-cols-3 gap-2 pt-4">
        {items.map(([k, n, p]) => (
          <div key={n} className="rounded-xl border border-iron bg-panel p-2">
            <ProductArt kind={k} className="mx-auto h-12 w-12" />
            <p className="mt-1 truncate text-[0.72rem] font-semibold">{n}</p>
            <p className="tabular text-[0.72rem] text-ink-3">{p}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Rewards() {
  return (
    <div className="flex h-full flex-col gap-3 bg-[#fbfaf7] p-4">
      <div className="flex items-center justify-between text-sm">
        <span className="font-display font-bold">willow & wick</span>
        <span className="text-ink-3">Rewards / example</span>
      </div>
      <div className="rounded-2xl bg-ink p-4 text-white">
        <p className="text-xs text-white/75">Available balance</p>
        <p className="tabular mt-1 font-display text-4xl font-bold">250 pts</p>
        <p className="text-sm text-white/75">£2.50 sample value</p>
        <p className="mt-4 text-[0.7rem] font-semibold tracking-wide text-white/70">DEMO MEMBERSHIP</p>
      </div>
      <div className="rounded-xl border border-iron bg-panel p-3">
        <p className="font-semibold">Member offers</p>
        <p className="text-sm text-ink-3">Explore your eligible offers</p>
      </div>
      <p className="text-sm font-semibold text-link">Points history →</p>
      <div className="mt-auto rounded-xl border border-dashed border-iron-strong p-3 text-sm">
        <p className="font-semibold">One tap. Scan. Earn.</p>
        <p className="text-ink-3">Illustrative membership only. Till integration subject to discovery.</p>
      </div>
    </div>
  );
}

export function Checkout({ onOrder, ordered }: { onOrder: () => void; ordered: boolean }) {
  return (
    <div className="flex h-full flex-col bg-[#fbfaf7] p-4">
      <p className="text-xs text-ink-3">Example retailer checkout</p>
      <p className="mt-1 font-display text-xl font-bold">Your shopping bag</p>
      <ul className="mt-3 space-y-2">
        {[
          ["candle", "Amber candle", "£12.99"],
          ["mug", "Studio mug", "£14.99"],
        ].map(([k, n, p]) => (
          <li key={n} className="flex items-center gap-3 rounded-xl border border-iron bg-panel p-2">
            <ProductArt kind={k} className="h-10 w-10" />
            <span className="flex-1 font-semibold">{n}</span>
            <span className="tabular text-ink-2">{p}</span>
          </li>
        ))}
      </ul>
      <p className="tabular mt-3 flex justify-between border-t border-iron pt-3 font-semibold">
        <span>Total</span>
        <span>£27.98</span>
      </p>
      <button
        type="button"
        onClick={onOrder}
        disabled={ordered}
        className="btn btn-primary mt-auto w-full disabled:opacity-50"
      >
        {ordered ? "Order simulated" : "Simulate order →"}
      </button>
      <p className="mt-2 text-center text-xs text-ink-3">No payment is taken.</p>
    </div>
  );
}

export function Overview({ ordered, onReset }: { ordered: boolean; onReset: () => void }) {
  const stats = [
    ["Orders", ordered ? "13" : "12"],
    ["Revenue", ordered ? "£275.98" : "£248"],
    ["Stock", ordered ? "32" : "34"],
  ];
  return (
    <div className="flex h-full flex-col bg-[#f7f8f9] p-4">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg font-bold">Studio overview</p>
        <span className="rounded-full border border-iron px-2 py-0.5 text-xs text-ink-3">Sample data</span>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        {stats.map(([l, v]) => (
          <div key={l} className="rounded-xl border border-iron bg-panel p-2.5">
            <dt className="text-[0.72rem] text-ink-3">{l}</dt>
            <dd className="tabular font-display text-xl font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 rounded-xl border border-iron bg-panel p-3">
        <p className="text-xs font-semibold text-ink-3">Latest activity</p>
        <p className="mt-1 font-semibold">{ordered ? "13 demo orders" : "12 demo orders"}</p>
        {ordered && <p className="text-sm text-ok">New sample order · Amber candle, Studio mug</p>}
      </div>
      <button type="button" onClick={onReset} className="btn btn-secondary mt-auto w-full">
        Reset sample order
      </button>
    </div>
  );
}
