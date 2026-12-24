export function StarIcon({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 2.4 14.7 8l6.2.9-4.5 4.3 1.1 6.2L12 16.8 6.5 19.4l1.1-6.2L3.1 8.9 9.3 8 12 2.4Z"
        fill="#FFC20E"
        stroke="#C98A00"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}
