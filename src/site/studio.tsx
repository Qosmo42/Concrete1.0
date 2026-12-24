'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Copy, Dices, Download, Link2, Pause, Play, Undo2 } from 'lucide-react';

import { cssCode } from '@/light/css';
import { DEFAULT_LIGHT, SHAPES, type Light } from '@/light/rim-light';
import { LOOKS, reshape, shuffle } from '@/light/looks';
import { canDraw } from '@/light/painter';
import { promptText, reactUse } from '@/light/recipes';
import { pack, RANGES, unpack } from '@/light/share';
import { shapePath } from '@/light/shapes';

import { Code } from './code';
import { DoKey, Fader, LiveFader, Switch, Well } from './controls';
import { Hero } from './hero';
import { Picture, saveImage } from './picture';
import { Stage } from './stage';
import { STILL, videoSize } from './video-size';

const icon = (shape: (typeof SHAPES)[number]) => (
  <svg viewBox="-12 -12 24 24" aria-hidden>
    <path d={shapePath(shape, shape === 'pill' ? 20 : 17, shape === 'pill' ? 11 : 17)} />
  </svg>
);
const OUTLINES = SHAPES.map((shape) => ({
  value: shape,
  label: shape[0].toUpperCase() + shape.slice(1),
  icon: icon(shape),
}));

const FADERS = [
  ['width', 'Width', ''],
  ['height', 'Height', ''],
  ['x', 'X', '%'],
  ['y', 'Y', '%'],
  ['tilt', 'Tilt', '°'],
  ['soft', 'Soft side', '°'],
  ['line', 'Line', ''],
  ['blur', 'Blur', ''],
  ['tint', 'Tint', '%'],
  ['halo', 'Halo', '%'],
  ['grain', 'Grain', '%'],
] as const;

const WELLS = [
  ['top', 'Top'],
  ['bottom', 'Bottom'],
  ['glow', 'Halo'],
  ['rim', 'Line'],
] as const;

const FRAMES = [
  { value: '4:3', label: '4:3' },
  { value: '1:1', label: '1:1' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
];
const ratioOf = (frame: string) => {
  const [w, h] = frame.split(':').map(Number);
  return w / h;
};

/** Seconds a turn at each step of the Movement fader. 0 stands still, and every step is about a fifth faster than the last. */
const SPEEDS = [0, 40, 32, 26, 21, 17, 14, 11, 9, 7, 6];
/** The step nearest to a light's own speed, which a link can set to any second. */
const stepOf = (turn: number) => {
  if (!turn) return 0;
  const off = SPEEDS.map((seconds) => (seconds ? Math.abs(seconds - turn) : Infinity));
  return off.indexOf(Math.min(...off));
};

const TAKES = [
  { value: 'prompt', label: 'Prompt' },
  { value: 'react', label: 'React' },
  { value: 'css', label: 'CSS' },
];

/** The picture built up one layer at a time, from whatever is on the stage. */
const steps = (g: Light): { title: string; text: string; light: Light }[] => {
  const still = { ...g, turn: 0, transparent: false };
  return [
    {
      title: 'Background',
      text: 'A straight fade between two dark colours.',
      light: { ...still, line: 0, blur: 0, halo: 0, grain: 0 },
    },
    { title: 'Outline', text: 'One shape, drawn as a thin line.', light: { ...still, blur: 0, halo: 0, grain: 0 } },
    {
      title: 'Uneven blur',
      text: 'Nearly none on one side, a lot on the other. The line thickens with it, so the soft side stays bright.',
      light: { ...still, halo: 0, tint: 0, grain: 0 },
    },
    {
      title: 'Halo',
      text: 'A coloured, blurrier copy behind. White alone looks grey.',
      light: { ...still, halo: Math.max(still.halo, 40), grain: 0 },
    },
    {
      title: 'Grain',
      text: 'Film grain on the light. It also hides the bands dark fades get on screens.',
      light: { ...still, grain: Math.max(still.grain, 9) },
    },
  ];
};

/** Whether the person's system asks for less motion. */
const CALM = '(prefers-reduced-motion: reduce)';
const useCalm = () =>
  useSyncExternalStore(
    (tell) => {
      const calm = window.matchMedia(CALM);
      calm.addEventListener('change', tell);
      return () => calm.removeEventListener('change', tell);
    },
    () => window.matchMedia(CALM).matches,
    () => false,
  );

/** An angle as the fader shows it. */
const whole = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360;

const same = (a: Light, b: Light) =>
  pack({ ...a, turn: 0, transparent: false }) === pack({ ...b, turn: 0, transparent: false });

export function Studio({ source }: { source: string }) {
  const [light, setLight] = useState(DEFAULT_LIGHT);
  const [past, setPast] = useState<Light[]>([]);
  const [frame, setFrame] = useState('4:3');
  const [jump, setJump] = useState(0);
  const [take, setTake] = useState('prompt');
  const [ready, setReady] = useState(false);
  const [drawable, setDrawable] = useState(true);
  const [filmable, setFilmable] = useState(true);
  const [near, setNear] = useState(false);
  const [paused, setPaused] = useState(false);
  const calm = useCalm();
  const now = useRef(light);
  const actions = useRef<HTMLDivElement>(null);
  const lastEdit = useRef({ key: '', time: 0 });

  /** `key` names what is being changed: one long drag is one step back, however long the hand rests on the way. */
  const change = useCallback((next: Partial<Light>, key: string) => {
    const time = Date.now();
    const going = key === lastEdit.current.key && (key.startsWith('drag') || time - lastEdit.current.time < 800);
    lastEdit.current = { key, time };
    const before = now.current;
    now.current = { ...before, ...next };
    if (pack(before) === pack(now.current)) return;
    if (!going) setPast((list) => [...list.slice(-49), before]);
    setLight(now.current);
  }, []);

  const undo = useCallback(() => {
    setPast((list) => {
      if (!list.length) return list;
      now.current = list[list.length - 1];
      lastEdit.current = { key: '', time: 0 };
      setLight(now.current);
      setJump((count) => count + 1);
      return list.slice(0, -1);
    });
  }, []);

  const leap = useCallback(
    (next: Light) => {
      change(next, `leap ${Date.now()}`);
      setJump((count) => count + 1);
    },
    [change],
  );
  const surprise = () => leap(shuffle(now.current));

  // A pause holds the light on the stage. Its speed stays set, so a saved video still moves.
  const moves = light.turn > 0 && !calm;
  const moving = moves && !paused;
  const staged = useMemo(() => (moving ? light : { ...light, turn: 0 }), [light, moving]);

  /** Where the soft side is on screen, which is not where it was set while it travels. */
  const angle = useRef(light.soft);
  const follow = useRef<(soft: number) => void>(null);
  const onTurn = useCallback((soft: number) => {
    angle.current = soft;
    follow.current?.(whole(soft));
  }, []);
  /** The light as it is on screen this moment. */
  const seen = () => (moving ? { ...light, soft: angle.current } : light);
  /** Stops the light where it is, and sets it there: the dot, the link and the code then all agree. Not a step to undo. */
  const hold = () => {
    if (moving) {
      now.current = { ...now.current, soft: whole(angle.current) };
      setLight(now.current);
    }
    setPaused(true);
  };

  // A shared link opens on its own light.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const sent = unpack(query.get('r'));
    if (sent) {
      now.current = sent;
      setLight(sent);
    }
    const sentFrame = query.get('f');
    if (FRAMES.some((option) => option.value === sentFrame)) setFrame(sentFrame!);
    setDrawable(canDraw());
    setReady(true);
  }, []);

  // Asking the browser what it can film holds a slow phone up for a quarter of a second, so it waits until the keys are near.
  useEffect(() => {
    const view = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        view.disconnect();
        setNear(true);
      },
      { rootMargin: '400px' },
    );
    view.observe(actions.current!);
    return () => view.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let asked = true;
    videoSize(1, light.transparent).then((size) => asked && setFilmable(Boolean(size)));
    return () => {
      asked = false;
    };
  }, [near, light.transparent]);

  const query = `?r=${pack(light)}&f=${frame}`;
  useEffect(() => {
    if (!ready || (pack(light) === pack(DEFAULT_LIGHT) && frame === '4:3' && !window.location.search)) return;
    const timer = window.setTimeout(() => window.history.replaceState(null, '', query), 300);
    return () => window.clearTimeout(timer);
  }, [light, query, ready, frame]);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.shiftKey) return;
      event.preventDefault();
      undo();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [undo]);

  const ratio = ratioOf(frame);
  const prompt = useMemo(() => promptText(light), [light]);
  const css = useMemo(() => cssCode(light), [light]);
  const built = useMemo(() => steps(light), [light]);

  return (
    <>
      <Hero
        onSurprise={() => {
          surprise();
          document.getElementById('make')?.scrollIntoView();
        }}
      />

      <section className="studio" id="make" aria-label="Generator">
        <div className="left">
          <div className="stage" data-clear={light.transparent} style={{ '--ratio': ratio } as CSSProperties}>
            {drawable ? (
              <Stage light={staged} jump={jump} ratio={ratio} ready={ready} onChange={change} onTurn={onTurn}>
                {moves && (
                  <button type="button" className="key hold" onClick={paused ? () => setPaused(false) : hold}>
                    {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
                    {paused ? 'Play' : 'Pause'}
                  </button>
                )}
              </Stage>
            ) : (
              <p className="no-art">
                This browser has WebGL switched off, so there is no picture. The code still works.
              </p>
            )}
          </div>

          <div className="strip">
            <Switch label="Picture size" options={FRAMES} value={frame} onChange={setFrame} />
            <span className="hint">
              {moving
                ? 'Pause to pick the exact frame you save'
                : 'Move, resize or turn the shape, or drag the dot on its soft side'}
            </span>
            <div className="strip-keys">
              <DoKey
                tip="Copy link"
                icon={<Link2 aria-hidden />}
                act={() => navigator.clipboard.writeText(window.location.origin + window.location.pathname + query)}
                done="Link copied"
                failed="The browser blocked the copy"
              />
              <button
                type="button"
                className="key"
                onClick={undo}
                aria-label="Undo"
                data-tip="Undo"
                data-off={!past.length}
              >
                <Undo2 aria-hidden />
              </button>
              <button type="button" className="key" onClick={surprise}>
                <Dices aria-hidden />
                Surprise me
              </button>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="looks" role="group" aria-label="Ready-made lights">
            {LOOKS.map((look) => (
              <button
                key={look.name}
                type="button"
                className="look"
                aria-label={look.name}
                aria-pressed={same(look.light, light)}
                data-tip={look.name}
                onClick={() => leap({ ...look.light, turn: light.turn, transparent: light.transparent })}
              >
                <Picture light={look.light} />
              </button>
            ))}
          </div>

          <Switch
            label="Shape"
            options={OUTLINES}
            value={light.shape}
            onChange={(shape) => change(reshape(now.current, shape), `shape ${shape}`)}
          />

          <div className="faders">
            {FADERS.map(([key, label, unit]) => {
              const fader = { label, unit, range: RANGES[key], value: light[key] };
              if (key !== 'soft')
                return <Fader key={key} {...fader} onChange={(value) => change({ [key]: value }, key)} />;
              // Moving it stops the light, or it would slip out of the hand.
              return (
                <LiveFader
                  key={key}
                  {...fader}
                  ref={follow}
                  live={moving}
                  onChange={(value) => {
                    setPaused(true);
                    change({ soft: value }, key);
                  }}
                />
              );
            })}
          </div>

          <div className="wells">
            <button
              type="button"
              className="well"
              aria-label="Transparent background"
              aria-pressed={light.transparent}
              data-tip="Transparent background"
              onClick={() => change({ transparent: !light.transparent }, `transparent ${!light.transparent}`)}
            >
              <span className="checks" />
              <span>No fill</span>
            </button>
            {WELLS.map(([key, label]) => {
              const behind = key === 'top' || key === 'bottom';
              return (
                <Well
                  key={key}
                  label={label}
                  value={light[key]}
                  off={behind && light.transparent}
                  // A background colour brings the background back.
                  onChange={(value) => change({ [key]: value, ...(behind && { transparent: false }) }, key)}
                />
              );
            })}
          </div>

          <div>
            <Fader
              label="Movement"
              range={[0, SPEEDS.length - 1, 1]}
              value={stepOf(light.turn)}
              onChange={(step) => {
                // 0 stops the light where it is.
                if (!step) hold();
                change({ turn: SPEEDS[step] }, 'turn');
                setPaused(false);
              }}
            />
            {light.turn > 0 && (
              <p className="calm">
                Your system asks for less motion, so it stands still here.{filmable && ' A saved video moves.'}
              </p>
            )}
          </div>

          <div className="actions" ref={actions}>
            <DoKey
              main
              icon={<Copy aria-hidden />}
              act={() => navigator.clipboard.writeText(prompt)}
              done="Prompt copied"
              failed="The browser blocked the copy"
            >
              Copy prompt
            </DoKey>
            {drawable && (
              <DoKey
                icon={<Download aria-hidden />}
                act={() => saveImage(seen(), ratio)}
                done="Image saved"
                failed="The image could not be saved"
                note={`${light.turn ? 'The frame you see, ' : ''}4K ${light.transparent ? 'transparent PNG' : 'picture'}`}
              >
                <span className="sr">Save</span> {light.turn ? 'Frame' : 'Image'}
              </DoKey>
            )}
            {drawable && filmable && (
              <DoKey
                icon={<Download aria-hidden />}
                act={async (tell, signal) => {
                  const film = seen();
                  tell(0);
                  const { saveVideo } = await import('./video');
                  await saveVideo(film, ratio, tell, signal);
                }}
                done="Video saved"
                failed="The video could not be saved"
                note={
                  light.transparent
                    ? `Transparent WebM, ${light.turn ? `${light.turn}s loop` : `${STILL}s still`}`
                    : light.turn
                      ? `MP4, one ${light.turn}-second loop`
                      : `MP4, ${STILL} seconds, no motion`
                }
              >
                <span className="sr">Save</span> {light.turn ? 'Loop' : 'Video'}
              </DoKey>
            )}
          </div>
        </div>
      </section>

      <section className="take">
        <div className="take-head">
          <h2>Take it with you</h2>
          <Switch label="Kind of code" options={TAKES} value={take} onChange={setTake} />
        </div>
        {take === 'prompt' && <Code text={prompt} label="Prompt" name="Paste into your coding agent" />}
        {take === 'react' && (
          <>
            <Code text={reactUse(light)} label="How to use the component" name="Your light" />
            <Code text={source} label="The component" name="rim-light.tsx" />
          </>
        )}
        {take === 'css' && (
          <Code
            text={css}
            label="HTML and CSS"
            name={light.turn ? 'This version stands still. React has the motion.' : 'HTML and CSS'}
          />
        )}
      </section>

      <section className="made" id="made">
        <h2>How it’s made</h2>
        <ol>
          {built.map((step) => (
            <li key={step.title}>
              <Picture light={step.light} />
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
