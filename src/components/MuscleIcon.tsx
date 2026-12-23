import type { MuscleGroup } from "../lib/exercises";

interface MuscleIconProps {
  group: MuscleGroup;
  className?: string;
}

export function MuscleIcon({ group, className = "h-4 w-4" }: MuscleIconProps) {
  switch (group) {
    case "legs":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M8 3v7l-2 6v5" />
          <path d="M16 3v7l2 6v5" />
          <path d="M8 10h8" />
          <path d="M6 16h3" />
          <path d="M15 16h3" />
        </svg>
      );
    case "glutes":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M5 6h14" />
          <path d="M6 6c-2 3-2 7 1 10l1 4" />
          <path d="M18 6c2 3 2 7-1 10l-1 4" />
          <path d="M12 10v6" />
        </svg>
      );
    case "chest":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4 8c0-2 2-3 4-3h8c2 0 4 1 4 3v5c0 3-2.5 5-5 5H9c-2.5 0-5-2-5-5V8Z" />
          <path d="M12 5v11" />
          <path d="M7 11h10" />
        </svg>
      );
    case "back":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M5 6l7 3 7-3" />
          <path d="M6 6l2 12h8l2-12" />
          <path d="M12 9v9" />
          <path d="M8.5 13.5 12 12l3.5 1.5" />
        </svg>
      );
    case "shoulders":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="6" cy="11" r="3" />
          <circle cx="18" cy="11" r="3" />
          <path d="M9 10h6" />
          <path d="M12 5v5" />
          <path d="M6 14v5" />
          <path d="M18 14v5" />
        </svg>
      );
    case "biceps":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M6 18h10a4 4 0 0 0 2-7.5c-1.5-.8-3.5-.3-4.5 1-1-2.5-3.5-3.5-5.5-2.5-1.8.9-2 3.2-2 5v4Z" />
          <path d="M6 11V7l3-1" />
        </svg>
      );
    case "triceps":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M9 4v7l4 9" />
          <path d="M15 4v7l-2 4" />
          <path d="M9 11h6" />
          <path d="M6 7h12" />
        </svg>
      );
    case "abs":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="6" y="4" width="12" height="16" rx="3" />
          <path d="M12 4v16" />
          <path d="M6 9.5h12" />
          <path d="M6 14.5h12" />
        </svg>
      );
    case "fight":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M13 2 4 14h7l-1 8 10-12h-7l0-8Z" />
        </svg>
      );
    case "cardio":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3 12h4l2-5 4 10 2-5h6" />
        </svg>
      );
  }
}
