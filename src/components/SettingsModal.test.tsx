import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsModal } from './SettingsModal';
import { DEFAULT_SETTINGS } from '../game/settings';

describe('SettingsModal', () => {
  it('renders sound, graphics quality, and accessibility sections', () => {
    render(
      <SettingsModal
        settings={{ ...DEFAULT_SETTINGS }}
        onChange={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: /settings/i })).toBeTruthy();
    expect(screen.getByText('Sound')).toBeTruthy();
    expect(screen.getByText('Graphics Quality')).toBeTruthy();
    expect(screen.getByText('Accessibility')).toBeTruthy();
  });

  it('updates mute, graphics quality, shake intensity, and accessibility toggles', () => {
    const onChange = vi.fn();
    render(
      <SettingsModal
        settings={{ ...DEFAULT_SETTINGS }}
        onChange={onChange}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /audio on/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ masterMuted: true }));

    fireEvent.click(screen.getByRole('button', { name: /music on/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ musicMuted: true }));

    const qualityGroup = screen.getByRole('radiogroup', { name: /graphics quality/i });
    fireEvent.click(within(qualityGroup).getByRole('radio', { name: 'Low' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ graphicsQuality: 'low' }));

    const shakeGroup = screen.getByRole('radiogroup', { name: /screen shake intensity/i });
    fireEvent.click(within(shakeGroup).getByRole('radio', { name: 'Low' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ shakeIntensity: 'low' }));

    fireEvent.click(screen.getByLabelText(/reduced motion/i));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ reducedMotion: true }));

    fireEvent.click(screen.getByLabelText(/high-contrast aim line/i));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ highContrastAim: true }));
  });

  it('calls onReset and onClose handlers including Escape key', () => {
    const onReset = vi.fn();
    const onClose = vi.fn();
    render(
      <SettingsModal
        settings={{ ...DEFAULT_SETTINGS }}
        onChange={vi.fn()}
        onReset={onReset}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /reset defaults/i }));
    expect(onReset).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
