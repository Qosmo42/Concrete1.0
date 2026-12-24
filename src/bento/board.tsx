'use client';

import { useEffect, useRef, type CSSProperties } from 'react';

import { canDrawNow, drawLights } from '@/light/painter';
import { settle, type Light } from '@/light/rim-light';
import { pack } from '@/light/share';
import { softToward } from '@/light/shapes';
import { Mark } from '@/site/mark';

import { COLUMNS, grown, ROWS, type Board as BoardData, type Words } from './boards';

/** Seconds the soft side takes to go once round. */
const TURN = 24;
/** Milliseconds between two paintings. The light moves slowly enough for thirty a second. */
const BEAT = 1000 / 31;
/** How much of a board has to be on screen before its light moves. Otherwise a tall screen would move five at once. */
const ENOUGH = 0.4;

/**
 * One board is painted in each frame of the screen, so scrolling stays smooth with several in view.
 * The one that has waited longest goes first, or on a slow phone the first board would take every turn.
 */
type Painting = { due: number; paint: (now: number) => void };
const queue = new Set<Painting>();
let frame = 0;
const turn = (now: number) => {
  frame = 0;
  let next: Painting | null = null;
  for (const one of queue) if (one.due <= now && (!next || one.due < next.due)) next = one;
  if (next) {
    queue.delete(next);
    next.paint(now);
  }
  if (queue.size && !frame) frame = requestAnimationFrame(turn);
};
const enqueue = (one: Painting) => {
  queue.add(one);
  if (!frame) frame = requestAnimationFrame(turn);
};

const FRAMES: [string, number][] = [
  ['4:3', 4 / 3],
  ['1:1', 1],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
];

/** The generator, open on this light, in the picture size nearest to the tile's. */
const opened = (light: Light, wide: number, high: number) => {
  const off = (ratio: number) => Math.abs(Math.log(ratio / (wide / high)));
  const [frame] = FRAMES.reduce((best, next) => (off(next[1]) < off(best[1]) ? next : best));
  return `/?r=${pack(light)}&f=${frame}#make`;
};

const ICONS = {
  play: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path
        d="M8.5 5.2c0-.9 1-1.5 1.8-1l9.3 5.9c.7.5.7 1.5 0 2l-9.3 6c-.8.5-1.8-.1-1.8-1Z"
        transform="translate(-1 .9)"
      />
    </svg>
  ),
  voice: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      {['M3 10.5v3', 'M7.5 7v10', 'M12 3.5v17', 'M16.5 8v8', 'M21 10.5v3'].map((d) => (
        <path key={d} className="voice-bar" d={d} />
      ))}
    </svg>
  ),
  mark: <Mark />,
};

function Say({ words }: { words: Words }) {
  return (
    <span
      className="tile-words"
      data-place={words.place ?? 'middle'}
      style={{ '--size': words.size ?? 2, '--drop': words.drop ?? 0 } as CSSProperties}
    >
      {words.icon && <span className="tile-icon">{ICONS[words.icon]}</span>}
      {words.text && <span className="tile-text">{words.text}</span>}
      {words.note && <span className="tile-note">{words.note}</span>}
      {words.button && <span className="tile-button">{words.button}</span>}
    </span>
  );
}

export function Board({ board }: { board: BoardData }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = box.current!;
    const links = [...root.querySelectorAll<HTMLElement>('.tile')];
    const canvases = links.map((link) => link.querySelector('canvas')!);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const lights = board.whole ? [board.whole] : board.tiles.map((tile) => tile.light);
    const soft = lights.map((light) => light.soft);
    /** Where the pointer is from each light's middle, while it is over it. The soft side turns to face it. */
    const pull: ([number, number] | null)[] = lights.map(() => null);
    let seen = false;
    let moves = false;
    let last = 0;
    let time = 0;

    const paint = (now: number) => {
      if (!canDrawNow()) return ask();
      const passed = last ? Math.min(now - last, 100) / 1000 : 0;
      last = now;
      if (!calm.matches) time += passed;
      // A light that moves is drawn a little coarser than one that stands still, or a weak graphics chip falls behind.
      const ratio = Math.min(window.devicePixelRatio || 1, calm.matches ? 2 : 1.5);
      const outer = root.getBoundingClientRect();
      const placeOf = (box: HTMLElement) => {
        const { left, top } = box.getBoundingClientRect();
        return {
          x: Math.round((left - outer.left) * ratio),
          y: Math.round((top - outer.top) * ratio),
          width: Math.round(box.clientWidth * ratio),
          height: Math.round(box.clientHeight * ratio),
        };
      };
      const whole = placeOf(root);
      const tiles = canvases.map(placeOf);

      const spots = lights.map((light, i) => {
        const facing = pull[i];
        if (facing) {
          const away = ((softToward(light, ...facing) - soft[i] + 540) % 360) - 180;
          soft[i] += (((away + 540) % 360) - 180) * (1 - Math.exp(-passed * 7));
        } else if (!calm.matches) soft[i] += (passed * 360 * board.tiles[i].spin) / TURN;
        const spot = { ...(board.whole ? whole : tiles[i]), light: { ...light, soft: soft[i] } };
        if (!board.tiles[i].morph) return spot;
        const { shape, from, part } = grown(time);
        return { ...spot, light: { ...spot.light, shape }, from, morph: settle(part) };
      });
      const copy = drawLights(spots);
      if (!copy) return;

      // Each tile shows its own light, or its part of the one behind them all.
      canvases.forEach((canvas, i) => {
        const { x, y, width, height } = tiles[i];
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        copy(canvas, x, y);
      });
      // The first time there is something to see, the tiles light up.
      if (!root.dataset.lit) root.dataset.lit = 'true';
      mine.due = now + BEAT;
      if (moves && !calm.matches) ask();
    };
    const mine: Painting = { due: 0, paint };
    const ask = () => {
      if (seen) enqueue(mine);
    };

    const size = new ResizeObserver(ask);
    size.observe(root);
    const view = new IntersectionObserver(
      ([entry]) => {
        seen = entry.isIntersecting;
        if (!seen) queue.delete(mine);
        moves = entry.intersectionRatio >= ENOUGH;
        last = 0;
        ask();
      },
      { rootMargin: '80px', threshold: [0, ENOUGH] },
    );
    view.observe(root);

    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || calm.matches) return;
      lights.forEach((light, i) => {
        const on = board.whole ? root : links[i];
        const { left, top, width, height } = on.getBoundingClientRect();
        const [x, y] = [event.clientX - left, event.clientY - top];
        const over = x >= 0 && y >= 0 && x <= width && y <= height;
        pull[i] = over ? [x - width * (0.5 + light.x / 100), y - height * (0.5 + light.y / 100)] : null;
      });
    };
    const leave = () => pull.fill(null);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerleave', leave);
    calm.addEventListener('change', ask);

    return () => {
      queue.delete(mine);
      size.disconnect();
      view.disconnect();
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerleave', leave);
      calm.removeEventListener('change', ask);
    };
  }, [board]);

  return (
    <div className="board" ref={box}>
      {board.tiles.map(({ at: [x, y, w, h], light, words, morph }, i) => (
        <a
          key={i}
          className="tile"
          href={opened(light, board.whole ? COLUMNS : w, board.whole ? ROWS : h)}
          aria-label={`Open this ${light.shape} in the generator${words?.text && !morph ? `: ${words.text}` : ''}`}
          // Nine windows onto one light are one link for the keyboard.
          tabIndex={board.whole && i ? -1 : undefined}
          aria-hidden={board.whole && i ? true : undefined}
          style={
            {
              gridArea: `${y + 1} / ${x + 1} / span ${h} / span ${w}`,
              background: `linear-gradient(${light.top}, ${light.bottom})`,
              '--late': x + y,
            } as CSSProperties
          }
        >
          <canvas aria-hidden />
          {words && <Say words={words} />}
        </a>
      ))}
    </div>
  );
}
