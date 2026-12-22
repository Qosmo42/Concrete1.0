"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

/** Length of one full cycle (build-up, hold, fade) in ms – must match `bp-cycle` in globals.css. */
const CYCLE_MS = 14000;

const INK = "#d6eaff";
const ACCENT = "#e5a832";
const FONT = "var(--font-poppins), sans-serif";

// Plan geometry (viewBox units, 40 units = 1 m, drawn at 1:100). Wall centre-lines.
const L = 145;
const R = 625;
const T = 115;
const B = 435;
const X1 = 361; // living/kitchen | hall
const X2 = 461; // hall | bedrooms
const YM = 275; // mid line
const YB = 355; // bathroom | utility
const EXT = 9; // exterior wall thickness
const INT = 4.5; // interior wall thickness
const hx = EXT / 2;

type Gap = [number, number];

/** `--d` = animation delay (seconds) for each stroke, so the drawing builds up in stages. */
const d = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;

function Line({ path, delay, className = "" }: { path: string; delay: number; className?: string }) {
  return <path d={path} pathLength={1} className={`bp-draw ${className}`} style={d(delay)} />;
}

function Txt({
  x,
  y,
  delay,
  children,
  size = 14,
  weight = 400,
  anchor = "start",
  rotate,
  fill = INK,
  spacing,
}: {
  x: number;
  y: number;
  delay: number;
  children: ReactNode;
  size?: number;
  weight?: number;
  anchor?: "start" | "middle" | "end";
  rotate?: number;
  fill?: string;
  spacing?: number;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize={size}
      fontWeight={weight}
      letterSpacing={spacing}
      fill={fill}
      stroke="none"
      fontFamily={FONT}
      transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined}
      className="bp-fade"
      style={d(delay)}
    >
      {children}
    </text>
  );
}

/** Wall centre-line segments between a and b, leaving openings (doors/windows) as gaps. */
function wall(orient: "H" | "V", fixed: number, a: number, b: number, gaps: Gap[] = []) {
  const out: string[] = [];
  let from = a;
  for (const [g1, g2] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g1 > from) out.push(orient === "H" ? `M${from} ${fixed} H${g1}` : `M${fixed} ${from} V${g1}`);
    from = g2;
  }
  if (from < b) out.push(orient === "H" ? `M${from} ${fixed} H${b}` : `M${fixed} ${from} V${b}`);
  return out.join(" ");
}

/** Window symbol (frame lines + glass) filling a gap in a wall. */
function WindowSym({ orient, at, a, b, delay }: { orient: "H" | "V"; at: number; a: number; b: number; delay: number }) {
  const o = [-3, 0, 3];
  const lines = o.map((k) => (orient === "H" ? `M${a} ${at + k} H${b}` : `M${at + k} ${a} V${b}`)).join(" ");
  const jambs = orient === "H" ? `M${a} ${at - hx} V${at + hx} M${b} ${at - hx} V${at + hx}` : `M${at - hx} ${a} H${at + hx} M${at - hx} ${b} H${at + hx}`;
  return (
    <>
      <rect
        x={orient === "H" ? a : at - 3}
        y={orient === "H" ? at - 3 : a}
        width={orient === "H" ? b - a : 6}
        height={orient === "H" ? 6 : b - a}
        fill="#60b4ff"
        stroke="none"
        className="bp-glass"
        style={d(delay + 0.6)}
      />
      <Line path={`${lines} ${jambs}`} delay={delay} className="bp-thin" />
    </>
  );
}

/** Door symbol: leaf at 90° plus the swing arc. `dir` is the side the door opens towards (+1 down/right). */
function DoorSym({ orient, at, a, b, dir, delay }: { orient: "H" | "V"; at: number; a: number; b: number; dir: 1 | -1; delay: number }) {
  const w = b - a;
  const path =
    orient === "H"
      ? `M${a} ${at} V${at + dir * w} M${b} ${at} A${w} ${w} 0 0 ${dir === 1 ? 1 : 0} ${a} ${at + dir * w}`
      : `M${at} ${a} H${at + dir * w} M${at} ${b} A${w} ${w} 0 0 ${dir === 1 ? 0 : 1} ${at + dir * w} ${a}`;
  return <Line path={path} delay={delay} className="bp-thin" />;
}

const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y} h${w} v${h} h${-w} Z`;
const ell = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;

// ---- openings -------------------------------------------------------------
const topGaps: Gap[] = [[200, 320], [510, 590]];
const rightGaps: Gap[] = [[160, 230], [290, 320]];
const bottomGaps: Gap[] = [[386, 436], [200, 320], [530, 580]];
const leftGaps: Gap[] = [[160, 230], [340, 400]];

const extWalls = [
  wall("H", T, L - hx, R + hx, topGaps),
  wall("V", R, T + hx, B - hx, rightGaps),
  wall("H", B, L - hx, R + hx, bottomGaps),
  wall("V", L, T + hx, B - hx, leftGaps),
].join(" ");
const intWalls = [
  wall("V", X1, T + hx, B - hx, [[150, 210], [350, 390]]),
  wall("V", X2, T + hx, B - hx, [[215, 255], [295, 335], [380, 420]]),
  wall("H", YM, L + hx, X1 - INT / 2, [[200, 320]]),
  wall("H", YM, X2 + INT / 2, R - hx),
  wall("H", YB, X2 + INT / 2, R - hx),
].join(" ");

// ---- furniture ------------------------------------------------------------
const living = [
  rect(185, 236, 110, 28), "M185 244 H295 M221.7 244 V264 M258.3 244 V264", // sofa
  rect(215, 188, 50, 28), // coffee table
  rect(312, 150, 30, 28), rect(312, 190, 30, 28), // armchairs
  ell(168, 136, 9, 9), ell(168, 136, 4, 4), // plant
].join(" ");
const rug = rect(195, 175, 90, 55);
const kitchen = [
  rect(150, 282, 22, 48), rect(154, 292, 14, 20), ell(161, 302, 4, 4), // counter + sink
  rect(325, 282, 30, 28), "M325 282 L355 310 M355 282 L325 310", // fridge
  rect(225, 340, 100, 50), // dining table
  rect(233, 330, 16, 8), rect(261, 330, 16, 8), rect(289, 330, 16, 8), // chairs
  rect(233, 392, 16, 8), rect(261, 392, 16, 8), rect(289, 392, 16, 8),
  rect(213, 355, 8, 16), rect(329, 355, 8, 16),
].join(" ");
const master = [
  rect(515, 127, 80, 80), rect(521, 131, 32, 18), rect(557, 131, 32, 18), "M515 165 H595", // bed
  rect(497, 127, 14, 14), rect(599, 127, 14, 14), // bedside tables
  rect(598, 237, 22, 35), "M598 237 L620 272 M620 237 L598 272", // wardrobe
].join(" ");
const bath = [
  rect(575, 281, 45, 45), "M575 281 L620 326 M620 281 L575 326", ell(597.5, 303.5, 3, 3), // shower
  rect(525, 281, 22, 11), ell(536, 303, 10, 13), // WC
  rect(530, 333, 40, 17), ell(550, 341.5, 8, 6), // basin
].join(" ");
const utility = [
  rect(510, 360, 70, 15), // worktop
  rect(585, 398, 30, 30), ell(600, 413, 10, 10), // washing machine
].join(" ");
const stairTreads = Array.from({ length: 12 }, (_, i) => `M371 ${122 + i * 9.5} H451`).join(" ");

/**
 * Detailed architectural floor plan (top view) that draws itself line by line, holds, then restarts.
 * Pure SVG + CSS (see `.bp-*` in globals.css); the key remount below restarts the loop.
 */
export function BlueprintDrawing() {
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // static, finished drawing
    const id = window.setInterval(() => setRun((n) => n + 1), CYCLE_MS);
    return () => window.clearInterval(id);
  }, []);

  const vAxes = [L, X1, X2, R];
  const hAxes = [T, YM, B];
  const dimTxt = { size: 12, weight: 600, anchor: "middle" as const, fill: ACCENT };

  return (
    <div className="relative aspect-[4/3] overflow-hidden bg-navy">
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            "linear-gradient(#5aa4d6 1px, transparent 1px), linear-gradient(90deg, #5aa4d6 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />
      <svg
        viewBox="0 0 800 600"
        role="img"
        aria-label="Animated architectural ground floor plan of a house, seen from above, with rooms, doors, windows, furniture and dimensions being drawn"
        className="relative h-full w-full"
        fill="none"
        stroke={INK}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g key={run} className="bp-cycle">
          {/* sheet border + titles */}
          <Line path="M10 10 H790 V590 H10 Z" delay={0} className="bp-thin" />
          <Txt x={30} y={44} delay={0.4} size={17} weight={700} spacing={1.5}>GROUND FLOOR PLAN</Txt>
          <Txt x={30} y={62} delay={0.6} size={12}>SCALE 1:100 · ALL DIMENSIONS IN METRES</Txt>

          {/* grid axes with bubbles */}
          {vAxes.map((x, i) => (
            <g key={`v${x}`}>
              <path d={`M${x} 100 V506`} strokeDasharray="14 4 3 4" className="bp-fade bp-thin" style={d(0.5 + i * 0.12)} />
              <circle cx={x} cy={86} r={12} className="bp-fade" style={d(0.6 + i * 0.12)} />
              <Txt x={x} y={91} delay={0.7 + i * 0.12} size={13} weight={600} anchor="middle">{i + 1}</Txt>
            </g>
          ))}
          {hAxes.map((y, i) => (
            <g key={`h${y}`}>
              <path d={`M124 ${y} H650`} strokeDasharray="14 4 3 4" className="bp-fade bp-thin" style={d(0.8 + i * 0.12)} />
              <circle cx={110} cy={y} r={12} className="bp-fade" style={d(0.9 + i * 0.12)} />
              <Txt x={110} y={y + 5} delay={1.0 + i * 0.12} size={13} weight={600} anchor="middle">{"ABC"[i]}</Txt>
            </g>
          ))}

          {/* walls (poché): exterior then interior */}
          <Line path={extWalls} delay={1.4} className="bp-wall" />
          <Line path={intWalls} delay={2.8} className="bp-wall-i" />

          {/* windows */}
          <WindowSym orient="H" at={T} a={200} b={320} delay={3.8} />
          <WindowSym orient="H" at={T} a={510} b={590} delay={3.9} />
          <WindowSym orient="V" at={R} a={160} b={230} delay={4.0} />
          <WindowSym orient="V" at={R} a={290} b={320} delay={4.1} />
          <WindowSym orient="H" at={B} a={200} b={320} delay={4.2} />
          <WindowSym orient="H" at={B} a={530} b={580} delay={4.3} />
          <WindowSym orient="V" at={L} a={160} b={230} delay={4.4} />
          <WindowSym orient="V" at={L} a={340} b={400} delay={4.5} />

          {/* doors */}
          <DoorSym orient="H" at={B} a={386} b={436} dir={-1} delay={4.8} />
          <DoorSym orient="V" at={X1} a={350} b={390} dir={-1} delay={5.0} />
          <DoorSym orient="V" at={X2} a={215} b={255} dir={1} delay={5.1} />
          <DoorSym orient="V" at={X2} a={295} b={335} dir={1} delay={5.2} />
          <DoorSym orient="V" at={X2} a={380} b={420} dir={1} delay={5.3} />

          {/* staircase */}
          <Line path={`M371 122 H451 V236 H371 Z ${stairTreads}`} delay={5.5} className="bp-thin" />
          <Line path="M411 228 V134 M405 142 L411 132 L417 142" delay={6.0} />
          <Txt x={411} y={252} delay={6.2} size={10} weight={600} anchor="middle" spacing={1}>UP</Txt>

          {/* furniture */}
          <Line path={living} delay={6.0} className="bp-thin" />
          <path d={rug} strokeDasharray="5 4" className="bp-fade bp-thin" style={d(6.4)} />
          <Line path={kitchen} delay={6.5} className="bp-thin" />
          <Line path={master} delay={7.0} className="bp-thin" />
          <Line path={bath} delay={7.4} className="bp-thin" />
          <Line path={utility} delay={7.7} className="bp-thin" />
          <path d={rect(392, 408, 38, 20)} strokeDasharray="4 3" className="bp-fade bp-thin" style={d(7.8)} />

          {/* room names */}
          <Txt x={252} y={150} delay={8.0} size={11} weight={600} anchor="middle" spacing={1}>LIVING ROOM</Txt>
          <Txt x={252} y={304} delay={8.1} size={11} weight={600} anchor="middle" spacing={1}>KITCHEN &amp; DINING</Txt>
          <Txt x={411} y={300} delay={8.2} size={11} weight={600} anchor="middle" spacing={1}>HALL</Txt>
          <Txt x={528} y={266} delay={8.3} size={10} weight={600} anchor="middle" spacing={1}>MASTER BEDROOM</Txt>
          <Txt x={598} y={343} delay={8.4} size={10} weight={600} anchor="middle" spacing={1}>BATH</Txt>
          <Txt x={540} y={408} delay={8.5} size={10} weight={600} anchor="middle" spacing={1}>UTILITY</Txt>

          {/* dimension chains */}
          <g stroke={ACCENT} strokeWidth={1.3}>
            <Line path={`M${L} 462 H${R} M${L} 454 V470 M${X1} 454 V470 M${X2} 454 V470 M${R} 454 V470 M${L} 488 H${R} M${L} 480 V496 M${R} 480 V496`} delay={8.8} />
            <Line path={`M665 ${T} V${B} M657 ${T} H673 M657 ${YM} H673 M657 ${YB} H673 M657 ${B} H673 M695 ${T} V${B} M687 ${T} H703 M687 ${B} H703`} delay={9.2} />
          </g>
          <Txt x={253} y={457} delay={9.8} {...dimTxt}>5.40</Txt>
          <Txt x={411} y={457} delay={9.9} {...dimTxt}>2.50</Txt>
          <Txt x={543} y={457} delay={10.0} {...dimTxt}>4.10</Txt>
          <Txt x={385} y={483} delay={10.1} {...dimTxt} size={13} weight={700}>12.00</Txt>
          <Txt x={659} y={195} delay={10.0} {...dimTxt} rotate={-90}>4.00</Txt>
          <Txt x={659} y={315} delay={10.1} {...dimTxt} rotate={-90}>2.00</Txt>
          <Txt x={659} y={395} delay={10.2} {...dimTxt} rotate={-90}>2.00</Txt>
          <Txt x={689} y={275} delay={10.3} {...dimTxt} rotate={-90} size={13} weight={700}>8.00</Txt>

          {/* north arrow */}
          <Line path="M735 40 m-20 0 a20 20 0 1 0 40 0 a20 20 0 1 0 -40 0 M735 22 L742 44 L735 40 L728 44 Z" delay={9.0} />
          <Txt x={735} y={72} delay={9.2} size={11} weight={700} anchor="middle">N</Txt>

          {/* scale bar */}
          <Line path="M40 540 H160 M40 534 V546 M80 534 V546 M120 534 V546 M160 534 V546 M40 543 H80 M120 543 H160" delay={9.4} />
          <Txt x={40} y={560} delay={10.0} size={11} anchor="middle">0</Txt>
          <Txt x={80} y={560} delay={10.0} size={11} anchor="middle">1</Txt>
          <Txt x={120} y={560} delay={10.0} size={11} anchor="middle">2</Txt>
          <Txt x={160} y={560} delay={10.0} size={11} anchor="middle">3 m</Txt>
          <Txt x={40} y={580} delay={11.0} size={10} spacing={0.5}>DO NOT SCALE FROM DRAWING</Txt>

          {/* title block */}
          <Line path="M470 518 H780 V582 H470 Z M470 540 H780 M470 562 H780 M640 562 V582 M720 562 V582" delay={9.8} className="bp-thin" />
          <Txt x={482} y={534} delay={10.6} size={15} weight={700} spacing={1.5}>LWK CONSULTANCY</Txt>
          <Txt x={482} y={556} delay={10.8} size={12}>RESIDENTIAL BUILDING · GROUND FLOOR PLAN</Txt>
          <Txt x={482} y={576} delay={11.0} size={11}>DWG A-101</Txt>
          <Txt x={652} y={576} delay={11.1} size={11}>1:100</Txt>
          <Txt x={732} y={576} delay={11.2} size={11}>REV C</Txt>
        </g>
      </svg>
    </div>
  );
}
