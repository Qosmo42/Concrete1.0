import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StartMenu } from './StartMenu';

describe('StartMenu component', () => {
  it('shows Start Game on a fresh save and Continue on returning saves', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const onSelectLevel = vi.fn();

    const { rerender } = render(
      <StartMenu
        mode="menu"
        progress={{}}
        isFullscreen={false}
        onStart={onStart}
        onSelectLevel={onSelectLevel}
        onOpenLevelSelect={vi.fn()}
        onBackToMenu={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /start game/i }));
    expect(onStart).toHaveBeenCalledTimes(1);

    rerender(
      <StartMenu
        mode="menu"
        progress={{ 1: { stars: 0, bestScore: 2200, completed: true } }}
        isFullscreen={false}
        onStart={onStart}
        onSelectLevel={onSelectLevel}
        onOpenLevelSelect={vi.fn()}
        onBackToMenu={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /continue · lv 2/i }));
    expect(onSelectLevel).toHaveBeenCalledWith(2);
  });

  it('filters level cards by biome tab in level select mode', async () => {
    const user = userEvent.setup();

    render(
      <StartMenu
        mode="level_select"
        progress={{}}
        isFullscreen={false}
        onStart={vi.fn()}
        onSelectLevel={vi.fn()}
        onOpenLevelSelect={vi.fn()}
        onBackToMenu={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    expect(screen.getByText('Meadow Outpost')).toBeInTheDocument();
    expect(screen.getByText('Redrock Span')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Alpine' }));
    expect(screen.queryByText('Meadow Outpost')).not.toBeInTheDocument();
    expect(screen.getByText('Pinecrest Keeps')).toBeInTheDocument();
    expect(screen.getByText('Crown Fortress')).toBeInTheDocument();
  });

  it('opens character selection from the Flock button and unlocked level cards when provided', async () => {
    const user = userEvent.setup();
    const onOpenCharacterSelect = vi.fn();
    const onCustomizeLevel = vi.fn();

    const { rerender } = render(
      <StartMenu
        mode="menu"
        progress={{ 1: { stars: 1, bestScore: 8000, completed: true } }}
        isFullscreen={false}
        onStart={vi.fn()}
        onSelectLevel={vi.fn()}
        onOpenLevelSelect={vi.fn()}
        onOpenCharacterSelect={onOpenCharacterSelect}
        onCustomizeLevel={onCustomizeLevel}
        onBackToMenu={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /flock/i }));
    expect(onOpenCharacterSelect).toHaveBeenCalledWith(2);

    rerender(
      <StartMenu
        mode="level_select"
        progress={{ 1: { stars: 1, bestScore: 8000, completed: true } }}
        isFullscreen={false}
        onStart={vi.fn()}
        onSelectLevel={vi.fn()}
        onOpenLevelSelect={vi.fn()}
        onOpenCharacterSelect={onOpenCharacterSelect}
        onCustomizeLevel={onCustomizeLevel}
        onBackToMenu={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    await user.click(screen.getByText('Meadow Outpost'));
    expect(onCustomizeLevel).toHaveBeenCalledWith(1);
  });
});

