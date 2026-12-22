import { useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";

/** Called for each slot a gesture reaches. `isStart` marks the first one. Use functional updates. */
export type OnPaint = (key: string, isStart: boolean) => void;

type Drag = { id: number; x: number; y: number; start: string; last: string; painting: boolean };

const SLOP = 8;
const SAMPLE = 12;

function keyAt(surface: Element, x: number, y: number): string | undefined {
  // Looks through whatever is on top: the first day painted can bring up the save bar mid-drag.
  for (const hit of document.elementsFromPoint(x, y)) {
    if (!surface.contains(hit)) continue;
    const slot = hit.closest<HTMLElement>("[data-paint]");
    return slot && surface.contains(slot) ? slot.dataset["paint"] : undefined;
  }
  return undefined;
}

/**
 * Drag to paint over any elements with a `data-paint` key. Spread the result on their container and
 * give it `touch-action: pan-y pinch-zoom`. A tap, Enter and Space arrive as ordinary clicks on the
 * element, so handle those there. On touch a sideways drag paints and an up or down drag scrolls.
 */
export function useDragPaint(onPaint: OnPaint) {
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);

  function end(event: PointerEvent<HTMLElement>) {
    if (drag.current?.id !== event.pointerId) return;
    if (drag.current.painting) {
      swallowClick.current = true;
      // The click, if any, follows in this task. Later clicks, such as Enter, must get through.
      setTimeout(() => (swallowClick.current = false));
    }
    drag.current = null;
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary || event.button !== 0) return;
      const { clientX: x, clientY: y } = event;
      const start = keyAt(event.currentTarget, x, y);
      drag.current = start
        ? { id: event.pointerId, x, y, start, last: start, painting: false }
        : null;
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = drag.current;
      if (current?.id !== event.pointerId) return;
      const { clientX: x, clientY: y, currentTarget: surface } = event;
      const dx = x - current.x;
      const dy = y - current.y;
      if (!current.painting) {
        if (event.pointerType === "touch") {
          if (Math.hypot(dx, dy) < SLOP) return;
          if (Math.abs(dy) > Math.abs(dx)) {
            drag.current = null;
            return;
          }
        } else if ((keyAt(surface, x, y) ?? current.start) === current.start) return;
        current.painting = true;
        surface.setPointerCapture(event.pointerId);
        onPaint(current.start, true);
      }
      // Sample the line since the last event so a fast drag does not skip slots.
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / SAMPLE));
      for (let step = 1; step <= steps; step++) {
        const key = keyAt(
          surface,
          current.x + (dx * step) / steps,
          current.y + (dy * step) / steps,
        );
        if (key && key !== current.last) {
          current.last = key;
          onPaint(key, false);
        }
      }
      current.x = x;
      current.y = y;
    },
    onPointerUp: end,
    onPointerCancel: end,
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
