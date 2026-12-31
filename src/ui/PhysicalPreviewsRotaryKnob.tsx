/**
 * CircuitLoft — Phase 35 Universal Tactile SVG Rotary Encoder Knob
 *
 * Shared UI primitive (chunked into `ui-symbols` so both initial 3D HUDs and
 * lazy `schematic-studio` 2D PSpice Scope share one zero-preload module).
 * Public entrypoint remains `src/ui/InteractiveRotaryKnob.tsx`.
 *
 * Interaction contract (1:1 parity with 3D bench knobs):
 * - Hover LEFT half -> CCW arc glow + `◀` indicator; short click (< 5 px drag) -> `onStep(-1)`
 * - Hover RIGHT half -> CW arc glow + `▶` indicator; short click (< 5 px drag) -> `onStep(+1)`
 * - Drag (>= 5 px) -> smooth continuous stepping (right/up = +1, left/down = -1)
 * - Mouse wheel -> `onStep(±1)`; Arrow keys -> `onStep(±1)`
 * - Strict `dir="ltr"` / `.eng-ltr` isolation so left is always CCW and right is always CW.
 */

import React, { useCallback, useRef, useState } from 'react';

export interface InteractiveRotaryKnobProps {
  label: string;
  sublabel?: string;
  valueText?: string;
  /** Pointer rotation angle in degrees (continuous or -135..+135) */
  angleDeg: number;
  /** Accent color for active arc & pointer tick */
  accent?: string;
  /** 'sm' = 36px (FINE 0.1V / secondary), 'md' = 46px (COARSE 1V / primary) */
  size?: 'sm' | 'md';
  /** Emit single atomic step (-1 CCW, +1 CW); optional modifier info (`shiftKey`) for fast stepping */
  onStep: (delta: -1 | 1, opts?: { shiftKey?: boolean }) => void;
  /** Drag threshold per step in px (default 14) */
  dragPixelsPerStep?: number;
  /** Optional click handler on value readout (e.g. click TRIG LVL number to type directly) */
  onValueClick?: () => void;
  /** Optional custom node rendered in place of the value readout (e.g. inline numeric input) */
  valueSlot?: React.ReactNode;
  valueTestId?: string;
  disabled?: boolean;
  title?: string;
  testId?: string;
}

const DETENT_ANGLES = [-135, -108, -81, -54, -27, 0, 27, 54, 81, 108, 135] as const;

export const InteractiveRotaryKnob: React.FC<InteractiveRotaryKnobProps> = ({
  label,
  sublabel,
  valueText,
  angleDeg,
  accent = '#38bdf8',
  size = 'md',
  onStep,
  dragPixelsPerStep = 14,
  onValueClick,
  valueSlot,
  valueTestId,
  disabled = false,
  title,
  testId,
}) => {
  const dialRef = useRef<HTMLDivElement | null>(null);
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    accum: number;
    pendingDelta: number;
    pendingShift: boolean;
    rafId: number | null;
    didDrag: boolean;
  } | null>(null);

  const flushDragSteps = useCallback(() => {
    const st = dragRef.current;
    if (!st) return;
    st.rafId = null;
    const delta = st.pendingDelta;
    if (delta === 0) return;
    st.pendingDelta = 0;
    const dir: -1 | 1 = delta > 0 ? 1 : -1;
    // Cap per-frame steps so rapid mouse whips stay smooth at 60 FPS without synchronous re-solve storms
    const count = Math.min(Math.abs(delta), 3);
    const opts = { shiftKey: st.pendingShift };
    for (let i = 0; i < count; i++) {
      onStepRef.current(dir, opts);
    }
  }, []);

  const [hoverSide, setHoverSide] = useState<'left' | 'right' | null>(null);
  const [dragging, setDragging] = useState(false);

  const pxSize = size === 'sm' ? 36 : 46;

  const computeSide = useCallback((clientX: number): 'left' | 'right' => {
    const el = dialRef.current;
    if (!el) return 'right';
    const r = el.getBoundingClientRect();
    return clientX < r.left + r.width / 2 ? 'left' : 'right';
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled) return;
      const st = dragRef.current;
      if (!st || st.pointerId !== e.pointerId) {
        setHoverSide(computeSide(e.clientX));
        return;
      }
      const totalDist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
      if (totalDist >= 5) {
        st.didDrag = true;
      }
      if (st.didDrag) {
        const dx = e.clientX - st.lastX;
        const dy = st.lastY - e.clientY; // drag up increases
        st.accum += dx + dy * 0.85;
        st.pendingShift = e.shiftKey;
        const steps = Math.trunc(st.accum / dragPixelsPerStep);
        if (steps !== 0) {
          st.accum -= steps * dragPixelsPerStep;
          st.pendingDelta += steps;
          if (st.rafId === null) {
            if (typeof requestAnimationFrame === 'function') {
              st.rafId = requestAnimationFrame(flushDragSteps);
            } else {
              flushDragSteps();
            }
          }
        }
      }
      st.lastX = e.clientX;
      st.lastY = e.clientY;
    },
    [computeSide, disabled, dragPixelsPerStep, flushDragSteps]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled || e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setHoverSide(computeSide(e.clientX));
      setDragging(true);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        accum: 0,
        pendingDelta: 0,
        pendingShift: e.shiftKey,
        rafId: null,
        didDrag: false,
      };
    },
    [computeSide, disabled]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const st = dragRef.current;
      if (!st || st.pointerId !== e.pointerId) return;
      if (st.rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      if (st.pendingDelta !== 0) {
        const dir: -1 | 1 = st.pendingDelta > 0 ? 1 : -1;
        const count = Math.min(Math.abs(st.pendingDelta), 4);
        for (let i = 0; i < count; i++) {
          onStepRef.current(dir, { shiftKey: st.pendingShift });
        }
        st.pendingDelta = 0;
      }
      dragRef.current = null;
      setDragging(false);
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      if (!disabled && !st.didDrag) {
        const side = computeSide(e.clientX);
        onStepRef.current(side === 'left' ? -1 : 1, { shiftKey: e.shiftKey });
      }
    },
    [computeSide, disabled]
  );

  const handlePointerCancel = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (st.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(st.rafId);
    }
    dragRef.current = null;
    setDragging(false);
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (disabled) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY === 0) return;
      onStepRef.current(e.deltaY < 0 ? 1 : -1, { shiftKey: e.shiftKey });
    },
    [disabled]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        onStepRef.current(-1, { shiftKey: e.shiftKey });
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        onStepRef.current(1, { shiftKey: e.shiftKey });
      }
    },
    [disabled]
  );

  const tooltip =
    title ?? `${label}${sublabel ? ` (${sublabel})` : ''} — Click Left ◀ / Right ▶, Drag or Wheel`;

  return (
    <div
      dir="ltr"
      className={`vc-rotary-wrap eng-ltr size-${size} ${dragging ? 'dragging' : ''} ${
        disabled ? 'disabled' : ''
      }`}
      title={tooltip}
    >
      <div className="vc-rotary-head">
        <span className="vc-rotary-label">{label}</span>
        {sublabel && (
          <span className="vc-rotary-sub" style={{ color: accent }}>
            {sublabel}
          </span>
        )}
      </div>

      <div
        ref={dialRef}
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label}${sublabel ? ` ${sublabel}` : ''}`}
        aria-valuetext={valueText}
        aria-disabled={disabled}
        className={`vc-rotary-dial ${hoverSide ? `hover-${hoverSide}` : ''}`}
        style={{ width: pxSize + 18, height: pxSize }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          if (!dragRef.current) setHoverSide(null);
        }}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        data-testid={testId}
        data-hover-side={hoverSide ?? ''}
      >
        <span
          className={`vc-rotary-arrow left ${hoverSide === 'left' ? 'lit' : ''}`}
          style={{ color: hoverSide === 'left' ? accent : undefined }}
          aria-hidden="true"
        >
          ◀
        </span>

        <svg
          width={pxSize}
          height={pxSize}
          viewBox="-24 -24 48 48"
          className="vc-rotary-svg"
          direction="ltr"
          aria-hidden="true"
        >
          {/* Outer detent tick ring */}
          {DETENT_ANGLES.map((deg) => (
            <line
              key={deg}
              x1={0}
              y1={-21.5}
              x2={0}
              y2={-19.2}
              stroke="#64748b"
              strokeWidth={deg === 0 ? 1.5 : 1}
              strokeLinecap="round"
              transform={`rotate(${deg})`}
              opacity={0.75}
            />
          ))}

          {/* Left CCW hover arc */}
          <path
            d="M -14.5 11.5 A 18.5 18.5 0 0 1 -1.5 -18.4"
            fill="none"
            stroke={accent}
            strokeWidth={hoverSide === 'left' ? 2.4 : 1.1}
            strokeLinecap="round"
            opacity={hoverSide === 'left' ? 0.95 : 0.14}
          />

          {/* Right CW hover arc */}
          <path
            d="M 1.5 -18.4 A 18.5 18.5 0 0 1 14.5 11.5"
            fill="none"
            stroke={accent}
            strokeWidth={hoverSide === 'right' ? 2.4 : 1.1}
            strokeLinecap="round"
            opacity={hoverSide === 'right' ? 0.95 : 0.14}
          />

          {/* Machined brushed skirt & charcoal fluted body */}
          <circle cx={0} cy={0} r={16.2} fill="#111927" stroke="#475569" strokeWidth={1.3} />
          <circle
            cx={0}
            cy={0}
            r={13.2}
            fill="#1e293b"
            stroke={dragging || hoverSide ? accent : '#334155'}
            strokeWidth={1.35}
          />
          <circle cx={0} cy={0} r={9.8} fill="#0f172a" stroke="rgba(148,163,184,0.22)" strokeWidth={0.9} />

          {/* Rotatable pointer line */}
          <g transform={`rotate(${angleDeg})`}>
            <line
              x1={0}
              y1={-3.2}
              x2={0}
              y2={-12.6}
              stroke={accent}
              strokeWidth={size === 'sm' ? 2.3 : 2.6}
              strokeLinecap="round"
            />
            <circle cx={0} cy={-12.2} r={1.35} fill="#f8fafc" />
          </g>

          {/* Center anodized cap */}
          <circle cx={0} cy={0} r={2.5} fill="#334155" stroke="#64748b" strokeWidth={0.7} />
        </svg>

        <span
          className={`vc-rotary-arrow right ${hoverSide === 'right' ? 'lit' : ''}`}
          style={{ color: hoverSide === 'right' ? accent : undefined }}
          aria-hidden="true"
        >
          ▶
        </span>
      </div>

      {valueSlot ? (
        valueSlot
      ) : valueText ? (
        onValueClick ? (
          <button
            type="button"
            className="vc-rotary-val editable"
            onClick={onValueClick}
            data-testid={valueTestId}
            title="Click to type exact value"
          >
            {valueText}
          </button>
        ) : (
          <span className="vc-rotary-val" data-testid={valueTestId}>
            {valueText}
          </span>
        )
      ) : null}
    </div>
  );
};
