'use client';

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { RotateCw } from 'lucide-react';

import { blend } from '@/light/looks';
import { RimLight, settle, type Light } from '@/light/rim-light';
import { RANGES } from '@/light/share';
import { alongShape, bounds, pulled, softSpot, softToward, tiltBy, turned, type Grip } from '@/light/shapes';

/** How close to a line, in pixels, the shape jumps onto it. */
const PULL = 9;

/** The sides, then the corners, so a corner lies on top of the sides that meet in it. */
const GRIPS: Grip[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
const SIDES = GRIPS.slice(0, 4);
/** How far the knob that turns the shape sits from its box, in pixels: clear of the dot when both are on one side. */
const BESIDE = 36;
/** The arrow that points the way a grip pulls, once the shape's tilt has turned it. */
const arrow = ([x, y]: Grip, tilt: number) => {
  const eighth = Math.round(Math.atan2(y, x) / (Math.PI / 4) + tilt / 45);
  return `${['ew', 'nwse', 'ns', 'nesw'][((eighth % 4) + 4) % 4]}-resize`;
};

type Spot = { at: number; guide: number };
type Drag = {
  kind: 'move' | 'aim' | 'size' | 'turn';
  grip?: Grip;
  key: string;
  fromX: number;
  fromY: number;
  x: Spot[];
  y: Spot[];
  light: Light;
  moved?: boolean;
};

/** On one axis: the middle, both borders, and just inside both borders. All in percent of the frame, from its middle. */
const spots = (before: number, after: number): Spot[] => [
  { at: 0, guide: 50 },
  { at: -50, guide: 0 },
  { at: 50, guide: 100 },
  ...(after - before < 100
    ? [
        { at: -50 - before, guide: 0 },
        { at: 50 - after, guide: 100 },
      ]
    : []),
];

const pull = (raw: number, list: Spot[], room: number) => {
  const near = list.reduce((best, spot) => (Math.abs(spot.at - raw) < Math.abs(best.at - raw) ? spot : best));
  const caught = Math.abs(near.at - raw) <= room;
  return { value: Math.round((caught ? near.at : raw) * 10) / 10, guide: caught ? near.guide : null };
};
const within = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/**
 * The picture, moved by hand: drag it to place the shape, its box to resize it, the knob to turn it, the dot to turn the
 * soft side. On the box, Shift keeps the proportions and Alt keeps the middle in place. On the knob, Shift goes in steps.
 * A jump (a ready-made light, a surprise, an undo) is travelled to; a fader is followed at once.
 */
export function Stage({
  light,
  jump,
  ratio,
  ready,
  onChange,
  onTurn,
  children,
}: {
  light: Light;
  jump: number;
  ratio: number;
  ready: boolean;
  onChange: (next: Partial<Light>, key: string) => void;
  /** Hears where the soft side is, which only the picture knows while it travels. */
  onTurn: (soft: number) => void;
  /** Keys that lie on the picture. */
  children?: ReactNode;
}) {
  const [shown, setShown] = useState(light);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [dragging, setDragging] = useState<Drag['kind'] | null>(null);
  const at = useRef(light);
  const lastJump = useRef(jump);
  const drag = useRef<Drag | null>(null);
  /** The grip in the hand. The pointer is caught by the picture, so its own :hover is gone by then. */
  const [gripped, setGripped] = useState<Grip>();
  /** The side the knob was on when it was taken. It stays there until it is let go. */
  const [turnedBy, setTurnedBy] = useState<Grip>();

  useEffect(() => {
    const show = (next: Light) => {
      at.current = next;
      setShown(next);
    };
    const jumped = jump !== lastJump.current;
    lastJump.current = jump;
    if (!jumped || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return show(light);
    const from = at.current;
    const began = performance.now();
    let frame = requestAnimationFrame(function run(now) {
      const t = Math.max(0, (now - began) / 700);
      show(t < 1 ? blend(from, light, settle(t)) : light);
      if (t < 1) frame = requestAnimationFrame(run);
    });
    return () => cancelAnimationFrame(frame);
  }, [light, jump]);

  // Shape lengths are thousandths of the frame's short side; here they become percent of its width and height.
  const wide = 10 * Math.max(1, ratio);
  const high = 10 * Math.max(1, 1 / ratio);

  const press = (event: PointerEvent<HTMLDivElement>) => {
    // One finger moves the light. A second one would pull it to and fro between the two.
    if (event.button !== 0 || !event.isPrimary) return;
    const target = event.target as HTMLElement;
    if (target.closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const grip = GRIPS[Number(target.dataset.grip ?? -1)];
    const kind = grip ? 'size' : target.closest('.turn') ? 'turn' : target.closest('.handle') ? 'aim' : 'move';
    const edges = bounds(light);
    drag.current = {
      kind,
      grip,
      key: `drag ${kind} ${Date.now()}`,
      fromX: event.clientX,
      fromY: event.clientY,
      x: spots(edges.left / wide, edges.right / wide),
      y: spots(edges.top / high, edges.bottom / high),
      light,
    };
    setDragging(kind);
    setGripped(grip);
    if (kind === 'turn') setTurnedBy(side);
  };

  const size = (
    event: PointerEvent<HTMLDivElement>,
    { light: start, key }: Drag,
    grip: Grip,
    goX: number,
    goY: number,
  ) => {
    const box = event.currentTarget.getBoundingClientRect();
    const unit = 1000 / Math.min(box.width, box.height);
    const by = alongShape(start, goX * unit, goY * unit);
    const how = { keep: event.shiftKey, centred: event.altKey };
    const guide: (number | null)[] = [null, null];
    // A side meets the frame's lines only while the shape stands straight, and only when it is free to stop there.
    if (!start.tilt && !how.keep)
      [wide, high].forEach((percent, axis) => {
        if (!grip[axis]) return;
        const from = [start.x, start.y][axis] * percent + (grip[axis] * [start.width, start.height][axis]) / 2;
        const line = start.line / 2 / percent;
        const room = (PULL / [box.width, box.height][axis]) * 100;
        const to = pull((from + by[axis]) / percent, spots(-line, line), room);
        if (to.guide === null) return;
        by[axis] = to.value * percent - from;
        guide[axis] = to.guide;
      });
    const { width, height, x, y } = pulled(start, grip, by, RANGES.width, how);
    const place = (at: number) => Math.round(within(at, -75, 75) * 10) / 10;
    onChange({ width, height, x: place(start.x + x / wide), y: place(start.y + y / high) }, key);
    // As small or as big as it gets, it stops short of the line.
    const [low, most] = RANGES.width;
    setGuides({ x: width > low && width < most ? guide[0] : null, y: height > low && height < most ? guide[1] : null });
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || !event.isPrimary) return;
    const box = event.currentTarget.getBoundingClientRect();
    const start = held.light;
    if (held.kind === 'aim' || held.kind === 'turn') {
      const middleX = box.left + box.width * (0.5 + start.x / 100);
      const middleY = box.top + box.height * (0.5 + start.y / 100);
      const [x, y] = [event.clientX - middleX, event.clientY - middleY];
      // So close to the middle, a hair's breadth is half a turn.
      if (Math.hypot(x, y) <= 8) return;
      if (held.kind === 'aim') return onChange({ soft: softToward(start, x, y) }, held.key);
      const from = [held.fromX - middleX, held.fromY - middleY] as const;
      return onChange({ tilt: tiltBy(start.tilt, from, [x, y], event.shiftKey) }, held.key);
    }
    const goX = event.clientX - held.fromX;
    const goY = event.clientY - held.fromY;
    // A click is not a move.
    if (!held.moved && Math.hypot(goX, goY) < 3) return;
    held.moved = true;
    if (held.grip) return size(event, held, held.grip, goX, goY);
    const x = pull(within(start.x + (goX / box.width) * 100, -75, 75), held.x, (PULL / box.width) * 100);
    const y = pull(within(start.y + (goY / box.height) * 100, -75, 75), held.y, (PULL / box.height) * 100);
    onChange({ x: x.value, y: y.value }, held.key);
    setGuides({ x: x.guide, y: y.guide });
  };

  const drop = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return;
    drag.current = null;
    setDragging(null);
    setGripped(undefined);
    setTurnedBy(undefined);
    setGuides({ x: null, y: null });
  };

  const [dotX, dotY] = softSpot(shown);

  /** Beside a side's middle, this much of the frame's short side away from the shape's box. In percent of the frame. */
  const beside = ([sideX, sideY]: Grip, away: number) => {
    const [x, y] = turned(sideX * (shown.width / 2 + away), sideY * (shown.height / 2 + away), shown.tilt);
    return [50 + shown.x + x / wide, 50 + shown.y + y / high];
  };
  const hasRoom = (one: Grip) => beside(one, 80).every((v) => v > 0 && v < 100);
  // The first side with room for the knob. With room on none, it stays inside the frame, further in than the dot may be.
  const side = turnedBy ?? SIDES.find(hasRoom) ?? SIDES[0];
  const edge = hasRoom(side) ? 0 : BESIDE;
  const [knobX, knobY] = beside(side, 0);
  const [outX, outY] = turned(side[0] * BESIDE, side[1] * BESIDE, shown.tilt);

  return (
    <div
      className="art"
      data-ready={ready}
      data-dragging={dragging ?? undefined}
      style={{ cursor: gripped && arrow(gripped, shown.tilt) }}
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={drop}
      onPointerCancel={drop}
    >
      <RimLight {...shown} onTurn={onTurn} />
      {guides.x !== null && <span className="guide" data-axis="x" style={{ left: `${guides.x}%` }} />}
      {guides.y !== null && <span className="guide" data-axis="y" style={{ top: `${guides.y}%` }} />}
      <span
        className="box"
        style={{
          left: `${50 + shown.x}%`,
          top: `${50 + shown.y}%`,
          width: `${shown.width / wide}%`,
          height: `${shown.height / high}%`,
          transform: `translate(-50%, -50%) rotate(${shown.tilt}deg)`,
        }}
      >
        {GRIPS.map((grip, i) => (
          <span
            key={i}
            className="grip"
            data-grip={i}
            data-pulls={grip[0] && grip[1] ? 'both' : grip[0] ? 'x' : 'y'}
            data-held={grip === gripped}
            style={{
              left: `${50 + grip[0] * 50}%`,
              top: `${50 + grip[1] * 50}%`,
              cursor: arrow(gripped ?? grip, shown.tilt),
            }}
          />
        ))}
      </span>
      <span
        className="turn"
        style={{
          left: `clamp(3% + ${edge}px, ${knobX}% + ${outX}px, 97% - ${edge}px)`,
          top: `clamp(3% + ${edge}px, ${knobY}% + ${outY}px, 97% - ${edge}px)`,
        }}
      >
        <RotateCw aria-hidden />
      </span>
      {/* While the light travels round by itself there is no one place for the dot. */}
      {!shown.turn && (
        <span
          className="handle"
          style={{
            left: `${within(50 + shown.x + dotX / wide, 3, 97)}%`,
            top: `${within(50 + shown.y + dotY / high, 3, 97)}%`,
          }}
        />
      )}
      {children}
    </div>
  );
}
