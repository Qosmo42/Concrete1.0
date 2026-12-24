/**
 * Unit Tests for lib/utils.ts
 * Covers the cn() utility function (clsx + tailwind-merge)
 */
import { describe, it, expect } from 'vitest';
import { cn } from '../../lib/utils';

describe('cn (class name utility)', () => {
  it('should return empty string when no arguments provided', () => {
    expect(cn()).toBe('');
  });

  it('should return a single class name unchanged', () => {
    expect(cn('text-red-500')).toBe('text-red-500');
  });

  it('should merge multiple class names', () => {
    const result = cn('px-4', 'py-2', 'font-bold');
    expect(result).toContain('px-4');
    expect(result).toContain('py-2');
    expect(result).toContain('font-bold');
  });

  it('should resolve Tailwind class conflicts (last wins)', () => {
    // tailwind-merge should resolve px-4 vs px-8 → px-8
    const result = cn('px-4', 'px-8');
    expect(result).toBe('px-8');
  });

  it('should resolve text color conflicts', () => {
    const result = cn('text-red-500', 'text-blue-500');
    expect(result).toBe('text-blue-500');
  });

  it('should handle conditional classes via clsx', () => {
    const isActive = true;
    const result = cn('base', isActive && 'active', !isActive && 'inactive');
    expect(result).toContain('base');
    expect(result).toContain('active');
    expect(result).not.toContain('inactive');
  });

  it('should handle false and undefined values gracefully', () => {
    const result = cn('base', false, undefined, null, 'extra');
    expect(result).toContain('base');
    expect(result).toContain('extra');
  });

  it('should handle object syntax', () => {
    const result = cn({ 'bg-red-500': true, 'bg-blue-500': false });
    expect(result).toBe('bg-red-500');
  });

  it('should handle array syntax', () => {
    const result = cn(['flex', 'items-center']);
    expect(result).toContain('flex');
    expect(result).toContain('items-center');
  });

  it('should handle complex real-world usage', () => {
    const variant = 'primary';
    const result = cn(
      'rounded-lg px-4 py-2 font-medium transition-colors',
      variant === 'primary' && 'bg-teal-600 text-white hover:bg-teal-700',
      variant === 'secondary' && 'bg-gray-200 text-gray-800'
    );
    expect(result).toContain('rounded-lg');
    expect(result).toContain('bg-teal-600');
    expect(result).not.toContain('bg-gray-200');
  });

  it('should merge conflicting padding classes correctly', () => {
    const result = cn('p-4', 'px-2');
    // tailwind-merge resolves p-4 (all padding) with px-2 (horizontal padding)
    expect(result).toContain('px-2');
  });
});
