import React from 'react';

export function LogoMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="2" width="24" height="24" rx="6" fill="#172554" />
      <path
        d="M8.5 9.5C8.5 8.67 9.17 8 10 8H14V20H10C9.17 20 8.5 19.33 8.5 18.5V9.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M14 8H18C18.83 8 19.5 8.67 19.5 9.5V18.5C19.5 19.33 18.83 20 18 20H14V8Z"
        fill="#2563EB"
      />
      <line x1="14" y1="8" x2="14" y2="20" stroke="#172554" strokeWidth="1" />
    </svg>
  );
}
