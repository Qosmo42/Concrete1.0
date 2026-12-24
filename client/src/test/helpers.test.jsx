import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { formatDate, getInitials, isOverdue } from '../utils/helpers';
import { PriorityBadge, StatusBadge } from '../components/Badges';
import StatCard from '../components/StatCard';
import ConfirmModal from '../components/ConfirmModal';

describe('Utility helpers', () => {
  it('computes user initials accurately', () => {
    expect(getInitials('Alice Johnson')).toBe('AJ');
    expect(getInitials('Badri')).toBe('B');
    expect(getInitials('')).toBe('DT');
  });

  it('formats valid dates and handles empty values', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('2026-12-20T00:00:00.000Z')).toContain('2026');
  });

  it('detects overdue incomplete tasks accurately', () => {
    const past = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

    expect(isOverdue(past, 'To Do')).toBe(true);
    expect(isOverdue(past, 'Completed')).toBe(false);
    expect(isOverdue(future, 'In Progress')).toBe(false);
  });
});

describe('UI Components', () => {
  it('renders StatusBadge and PriorityBadge text', () => {
    render(
      <>
        <StatusBadge status="In Progress" />
        <PriorityBadge priority="Critical" />
      </>
    );
    expect(screen.getByText('In Progress')).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
  });

  it('renders StatCard values and subtitle', () => {
    render(<StatCard title="Total Projects" value={7} subtitle="Active workspaces" />);
    expect(screen.getByText('Total Projects')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('Active workspaces')).toBeInTheDocument();
  });

  it('triggers ConfirmModal callbacks', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmModal
        open={true}
        title="Delete Project"
        description="Confirm deletion"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    fireEvent.click(screen.getByText('Delete'));
    fireEvent.click(screen.getByText('Cancel'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
