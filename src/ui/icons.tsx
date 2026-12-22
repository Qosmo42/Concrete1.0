import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const CheckIcon = () => (
  <Icon>
    <path d="m3 8.5 3.5 3.5L13 4.5" />
  </Icon>
);
export const TildeIcon = () => (
  <Icon>
    <path d="M2.5 9.5c1.5-3 3.5-3 5.5-1.5s4 1.5 5.5-1.5" />
  </Icon>
);
export const CrossIcon = () => (
  <Icon>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
);
export const AlertIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="6.5" strokeWidth="1.5" />
    <path d="M8 4.8v3.7M8 11.2v.01" />
  </Icon>
);
export const ChevronLeftIcon = () => (
  <Icon>
    <path d="m10 3.5-4.5 4.5 4.5 4.5" />
  </Icon>
);
export const ChevronRightIcon = () => (
  <Icon>
    <path d="m6 3.5 4.5 4.5-4.5 4.5" />
  </Icon>
);
export const PeopleIcon = () => (
  <Icon>
    <path d="M1.5 13.5c0-2.5 1.8-4 4-4s4 1.5 4 4M11 9.5c2 0 3.5 1.5 3.5 4M11 2.8a2.2 2.2 0 0 1 0 4.4" />
    <circle cx="5.5" cy="5" r="2.2" />
  </Icon>
);
export const KeyIcon = () => (
  <Icon>
    <circle cx="5" cy="11" r="3" />
    <path d="m7.2 8.8 6.3-6.3M10.5 5.5l2 2" />
  </Icon>
);

/** Four days, one of them the day. */
export const CallyMark = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <rect x="1" y="1" width="10" height="10" rx="3" fill="#d9d0c2" />
    <rect x="13" y="1" width="10" height="10" rx="3" fill="#d9d0c2" />
    <rect x="1" y="13" width="10" height="10" rx="3" fill="#d9d0c2" />
    <rect x="13" y="13" width="10" height="10" rx="3" fill="#1f7a45" />
  </svg>
);
