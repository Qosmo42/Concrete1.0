import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'ETB',
    minimumFractionDigits: 2,
  }).format(amount);
}

export function generateStudentId(): string {
  const num = Math.floor(Math.random() * 999999).toString().padStart(6, '0');
  return `ALI-${num}`;
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

export function calculatePercentage(value: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((value / total) * 100);
}

export function getGradeFromScore(score: number, scheme: GradeScheme[] = defaultGradeScheme): string {
  const sorted = [...scheme].sort((a, b) => b.minScore - a.minScore);
  const grade = sorted.find((g) => score >= g.minScore);
  return grade?.grade || 'F';
}

export interface GradeScheme {
  grade: string;
  minScore: number;
  maxScore: number;
  description: string;
}

export const defaultGradeScheme: GradeScheme[] = [
  { grade: 'A+', minScore: 95, maxScore: 100, description: 'Outstanding' },
  { grade: 'A', minScore: 90, maxScore: 94, description: 'Excellent' },
  { grade: 'B+', minScore: 85, maxScore: 89, description: 'Very Good' },
  { grade: 'B', minScore: 80, maxScore: 84, description: 'Good' },
  { grade: 'C+', minScore: 75, maxScore: 79, description: 'Above Average' },
  { grade: 'C', minScore: 70, maxScore: 74, description: 'Average' },
  { grade: 'D', minScore: 50, maxScore: 69, description: 'Pass' },
  { grade: 'F', minScore: 0, maxScore: 49, description: 'Fail' },
];

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length) + '...';
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural || singular + 's');
}
