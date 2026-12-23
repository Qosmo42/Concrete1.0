import Link from "next/link";
import Arrow from "./Arrow";

export default function RotatingBadge({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/contact"
      aria-label="Book a consultation"
      className={`group flex h-32 w-32 items-center justify-center rounded-full bg-clay text-ink transition-transform duration-700 ease-(--ease-soft) hover:scale-105 ${className}`}
    >
      <svg viewBox="0 0 100 100" className="animate-spin-slow absolute inset-0 h-full w-full">
        <defs>
          <path id="badge-circle" d="M50 50 m-38 0 a38 38 0 1 1 76 0 a38 38 0 1 1 -76 0" />
        </defs>
        <text className="fill-ink text-[8px] uppercase">
          <textPath href="#badge-circle" textLength="234" lengthAdjust="spacing">Book a consultation • Since 2014 •</textPath>
        </text>
      </svg>
      <Arrow className="h-6 w-6 -rotate-45 transition-transform duration-500 group-hover:rotate-0" />
    </Link>
  );
}
