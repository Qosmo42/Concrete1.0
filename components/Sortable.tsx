"use client";

import { useRef, useState, type PointerEvent, type ReactElement } from "react";

type SortableProps = {
  className: string;
  onMove: (from: number, to: number) => void;
  /** Hanya lewat pegangan, juga dengan tetikus: untuk daftar berisi isian di atas peta, yang halamannya tidak ikut digulir. */
  handleOnly?: boolean;
  /** Tiap anak memerlukan key. */
  children: ReactElement[];
};

type Drag = { from: number; over: number; dx: number; dy: number };

/** Daftar yang urutannya diubah dengan menggeser. Di layar sentuh hanya lewat pegangan, supaya halaman tetap bisa digulir. */
export default function Sortable({ className, onMove, handleOnly = false, children }: SortableProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const startRef = useRef({ x: 0, y: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);

  const start = (event: PointerEvent<HTMLElement>, index: number) => {
    const onHandle = (event.target as Element).closest(".sortable-handle");
    if (event.button !== 0 || ((handleOnly || event.pointerType !== "mouse") && !onHandle)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    startRef.current = { x: event.pageX, y: event.pageY };
    setDrag({ from: index, over: index, dx: 0, dy: 0 });
  };

  const follow = (event: PointerEvent) => {
    if (!drag || !listRef.current) return;
    const { clientX: x, clientY: y } = event;
    const over = [...listRef.current.children].findIndex((item, index) => {
      const rect = item.getBoundingClientRect();
      // Kartu yang digeser dihitung di tempat asalnya.
      const left = rect.left - (index === drag.from ? drag.dx : 0);
      const top = rect.top - (index === drag.from ? drag.dy : 0);
      return x >= left && x <= left + rect.width && y >= top && y <= top + rect.height;
    });
    setDrag({
      from: drag.from,
      over: over === -1 ? drag.over : over,
      dx: event.pageX - startRef.current.x,
      dy: event.pageY - startRef.current.y,
    });
    if (handleOnly) return;
    const edge = 60;
    if (y < edge) window.scrollBy({ top: -16, behavior: "instant" });
    else if (y > window.innerHeight - edge) window.scrollBy({ top: 16, behavior: "instant" });
  };

  const drop = () => {
    if (drag && drag.over !== drag.from) onMove(drag.from, drag.over);
    setDrag(null);
  };

  const stateOf = (index: number) => {
    if (!drag) return "";
    if (index === drag.from) return "dragging";
    return index === drag.over ? "over" : "";
  };

  return (
    <div ref={listRef} className={className}>
      {children.map((child, index) => (
        <div
          key={child.key}
          className={`sortable-item ${stateOf(index)}`}
          style={drag?.from === index ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
          onPointerDown={(event) => start(event, index)}
          onPointerMove={follow}
          onPointerUp={drop}
          onPointerCancel={() => setDrag(null)}
        >
          {child}
          <span className="sortable-handle" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}
