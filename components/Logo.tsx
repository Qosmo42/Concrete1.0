import Link from "next/link";

export default function Logo({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="Maison Sorel — home"
      className={`group flex flex-col items-center leading-none ${className}`}
    >
      <span className="font-display text-[28px] font-normal tracking-[0.22em]">
        S<span className="italic tracking-normal text-clay">o</span>REL
      </span>
      <span className="mt-1 flex items-center gap-2 text-[8.5px] uppercase tracking-[0.42em] opacity-70">
        <span className="h-px w-3 bg-current" />
        Maison
        <span className="h-px w-3 bg-current" />
      </span>
    </Link>
  );
}
