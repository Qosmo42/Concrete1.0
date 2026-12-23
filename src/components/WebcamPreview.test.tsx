import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebcamPreview } from './WebcamPreview';

describe('WebcamPreview component', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1280,
    });
  });

  it('keeps video and canvas mounted while collapsed and shows active tracking indicator', async () => {
    const user = userEvent.setup();
    const onAttach = vi.fn();

    const { container } = render(
      <WebcamPreview
        status="active"
        errorMessage=""
        gesture="point"
        hasHand={true}
        showOverlay={true}
        onAttach={onAttach}
        onRetryCamera={vi.fn()}
        onDisableCamera={vi.fn()}
        onToggleOverlay={vi.fn()}
      />,
    );

    const videoBefore = container.querySelector('video');
    const canvasBefore = container.querySelector('canvas');
    const previewContainer = videoBefore?.closest('div[aria-hidden]') ?? null;
    expect(videoBefore).toBeInTheDocument();
    expect(canvasBefore).toBeInTheDocument();
    expect(previewContainer).not.toHaveAttribute('inert');

    await user.click(screen.getByRole('button', { name: /hide webcam preview/i }));

    // Collapsed toggle shows active state while video/canvas stay mounted with same DOM nodes
    const expandBtn = screen.getByRole('button', {
      name: /show webcam preview \(hand tracking active\)/i,
    });
    expect(expandBtn).toBeInTheDocument();
    expect(container.querySelector('video')).toBe(videoBefore);
    expect(container.querySelector('canvas')).toBe(canvasBefore);
    expect(previewContainer).toHaveAttribute('aria-hidden', 'true');
    expect(previewContainer).toHaveAttribute('inert');

    // onAttach should NOT have been called with null during collapse
    expect(onAttach).toHaveBeenCalledWith(videoBefore, canvasBefore);
    expect(onAttach).not.toHaveBeenCalledWith(null, null);

    // Re-expanding removes inert so controls become interactive again
    await user.click(expandBtn);
    expect(previewContainer).toHaveAttribute('aria-hidden', 'false');
    expect(previewContainer).not.toHaveAttribute('inert');
  });

  it('shows mouse-active fallback and retry button when camera permission is denied', async () => {
    const user = userEvent.setup();
    const onRetryCamera = vi.fn();

    render(
      <WebcamPreview
        status="denied"
        errorMessage="Camera permission denied. Mouse controls are active."
        gesture="none"
        hasHand={false}
        showOverlay={true}
        onAttach={vi.fn()}
        onRetryCamera={onRetryCamera}
        onDisableCamera={vi.fn()}
        onToggleOverlay={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/camera permission denied\. mouse controls are active\./i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /enable camera/i }));
    expect(onRetryCamera).toHaveBeenCalledTimes(1);
  });

  it('wires the skeleton overlay toggle control', async () => {
    const user = userEvent.setup();
    const onToggleOverlay = vi.fn();

    render(
      <WebcamPreview
        status="active"
        errorMessage=""
        gesture="pinch"
        hasHand={true}
        showOverlay={true}
        onAttach={vi.fn()}
        onRetryCamera={vi.fn()}
        onDisableCamera={vi.fn()}
        onToggleOverlay={onToggleOverlay}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: /hide hand skeleton overlay/i }),
    );
    expect(onToggleOverlay).toHaveBeenCalledTimes(1);
  });
});
