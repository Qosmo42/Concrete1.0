import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GameHudSnapshot } from '../game/types';
import { GameHud } from './GameHud';

const BASE_HUD: GameHudSnapshot = {
  phase: 'aiming',
  levelId: 1,
  levelName: 'Meadow Outpost',
  levelSubtitle: 'Topple your first timber shelter',
  theme: 'meadow',
  score: 4200,
  bestScore: 9500,
  pigsAlive: 1,
  pigsTotal: 2,
  birdsRemaining: ['red'],
  activeBird: 'chuck',
  abilityReady: false,
  isAiming: false,
  aimSource: 'none',
  powerPct: 0,
  yawDeg: 0,
  pitchDeg: 0,
  slowMotion: false,
  starsEarned: 0,
  bonusBirds: 0,
  isNewBest: false,
  handCursor: { x: 0.5, y: 0.5, visible: false, pinching: false },
  popups: [],
  muted: false,
  progressHint: '',
};

describe('GameHud accessibility & responsive layout', () => {
  it('keeps Score, Best, and Pigs visible in the HUD readout', () => {
    render(
      <GameHud
        hud={BASE_HUD}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    expect(screen.getByText('4,200')).toBeInTheDocument();
    expect(screen.getByText('9,500')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
  });

  it('renders a scrollable accessible victory dialog and focuses Next Level', () => {
    render(
      <GameHud
        hud={{ ...BASE_HUD, phase: 'victory', score: 3800, starsEarned: 0, bonusBirds: 0 }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /level cleared!/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.className).toContain('overflow-y-auto');
    expect(screen.getByRole('button', { name: /next level/i })).toHaveFocus();
    expect(screen.getByText(/reach 6,000 points/i)).toBeInTheDocument();
  });

  it('renders a scrollable accessible failure dialog and focuses Retry Level', () => {
    render(
      <GameHud
        hud={{ ...BASE_HUD, phase: 'failed', pigsAlive: 1 }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /out of birds/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.className).toContain('overflow-y-auto');
    expect(screen.getByRole('button', { name: /retry level/i })).toHaveFocus();
  });

  it('displays predicted target label while aiming, stats on victory, and feedback on failure', () => {
    const { rerender } = render(
      <GameHud
        hud={{ ...BASE_HUD, isAiming: true, powerPct: 68, pitchDeg: 24, predictedTarget: 'tnt' }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByText('Target: TNT')).toBeInTheDocument();

    rerender(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'victory',
          score: 14500,
          starsEarned: 2,
          bonusBirds: 1,
          blocksTotal: 8,
          blocksDestroyed: 6,
          birdsUsed: 2,
          birdsTotal: 3,
          abilitiesUsed: 1,
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('2/3')).toBeInTheDocument();

    rerender(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'failed',
          pigsAlive: 1,
          blocksTotal: 8,
          blocksDestroyed: 4,
          shotFeedback: 'Too short — pull back farther or aim higher',
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByText('Too short — pull back farther or aim higher')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
  });
});
