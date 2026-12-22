import { cn } from "@/utils/cn";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("size-6 shrink-0", className)}
    >
      <rect x="2" y="2" width="28" height="28" rx="8" fill="var(--accent)" />
      <path
        d="M8.5 13V11.2C8.5 10.26 9.26 9.5 10.2 9.5H21.8C22.74 9.5 23.5 10.26 23.5 11.2V20.8C23.5 21.74 22.74 22.5 21.8 22.5H18"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 16.5A6 6 0 0 1 14.5 22.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M8.5 19.6A2.9 2.9 0 0 1 11.4 22.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="8.6" cy="22.4" r="1.1" fill="#FFFFFF" />
    </svg>
  );
}
