import Link from "next/link";

export function Logo({ compact = false }) {
  return (
    <Link href="/" aria-label="Noqta POS | نقطة" className="flex min-w-0 items-center gap-3">
      <svg aria-hidden="true" viewBox="0 0 48 48" className="size-10 shrink-0">
        <rect x="3" y="3" width="42" height="42" rx="14" fill="#2563eb" />
        <path d="M12 14h4l3.2 17.1a3 3 0 0 0 3 2.4h12.5a3 3 0 0 0 2.9-2.2l2.4-10.1H18" fill="none" stroke="white" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="23" cy="38" r="2" fill="#67e8f9" />
        <circle cx="34" cy="38" r="2" fill="#67e8f9" />
        <path d="M23 20v7m4-7v7m4-7v7" stroke="#a5f3fc" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {!compact && (
        <span className="grid min-w-0">
          <strong className="truncate text-sm leading-5">Noqta POS</strong>
          <span lang="ar" className="text-xs text-muted-foreground">نقطة</span>
        </span>
      )}
    </Link>
  );
}
