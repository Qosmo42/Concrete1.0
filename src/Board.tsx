import { interpret, applyCommands, Command } from "./describe";
import { routeError } from "./routes";
import React, { useState, useRef } from "react";
import {
  Spec,
  reserved,
  reservationErrors,
  swapElements,
  swapSections,
  sectionKinds,
  moveSection,
  editSection,
  supply,
  stockErrors,
  planHeat,
  spec,
  profile,
  size,
  asSpec,
  resize,
  fits,
  makeUnit,
  Plan,
  Item,
  Point,
  seats,
  facilities,
  chairs,
  nextId,
  item,
  errors,
  generate,
  basics,
  rectangle,
  tables,
} from "./model";
import {
  Minus,
  Plus,
  Maximize,
  Scan,
  LockKeyhole,
  Trash2,
  Upload,
  RotateCcw,
  WandSparkles,
  Wind,
  Undo2,
} from "lucide-react";
export function Lotus() {
  return (
    <svg width="38" height="38" viewBox="0 0 50 50" fill="currentColor">
      <path d="M25 3Q13 18 25 33Q37 18 25 3M10 10Q8 30 23 36Q17 25 18 18Z M40 10Q42 30 27 36Q33 25 32 18Z M2 22Q5 41 24 40Q14 35 10 26Z M48 22Q45 41 26 40Q36 35 40 26Z" />
      <path
        fill="#ba8540"
        d="M7 41Q16 48 25 43Q34 48 43 41Q29 44 25 40Q21 44 7 41"
      />
    </svg>
  );
}
function Bouquet() {
  return (
    <g>
      {[0, 33, 68, 104, 151, 185, 224, 277, 312].map((r, i) => (
        <g key={r} transform={"rotate(" + r + ")"}>
          <path
            d="M0 0 Q.08 -.84 -.3 -1.76 Q.47 -1.31 0 0"
            fill={i % 2 ? "#7c9268" : "#b1b58a"}
          />
          <path
            d="M0 0 Q-.1 -1.3 -.82 -1.44 Q-.71 -.4 0 0"
            fill={i % 2 ? "#91a378" : "#c6b779"}
          />
        </g>
      ))}
      {[
        [0, 0, 1, "#b93d58"],
        [0.76, -0.51, 0.68, "#e08377"],
        [-0.64, 0.66, 0.58, "#bf5261"],
        [-0.83, -0.62, 0.74, "#ecac86"],
        [0.55, 0.74, 0.68, "#e7a44b"],
      ].map(([x, y, s, c], i) => (
        <g
          key={i}
          transform={"translate(" + x + " " + y + ") scale(" + s + ")"}
        >
          {Array.from({ length: 8 }, (_, j) => (
            <ellipse
              key={j}
              rx=".26"
              ry=".4"
              cy="-.32"
              transform={"rotate(" + 45 * j + ")"}
              fill={String(c)}
              stroke="#fff1dd"
              strokeWidth=".035"
            />
          ))}
          <circle r=".23" fill="#ffda87" />
        </g>
      ))}
    </g>
  );
}
export function Legend() {
  return (
    <div className="legend">
      {["Seated", "Available", "Reserved", "Accessible"].map((k, i) => (
        <span key={k}>
          <i className={"dot c" + i} />
          {k}
        </span>
      ))}
    </div>
  );
}
const palette: Record<string, string> = {
  Round: "#ae4562",
  Square: "#24796b",
  Rectangle: "#966008",
  Row: "#5959a3",
};
function groups(p: Plan) {
  const units = tables(p);
  return [...new Set(units.map((t) => t.kind))].map((kind) => ({
    kind,
    units: units.filter((t) => t.kind === kind),
  }));
}
function Bands({ p, climate }: { p: Plan; climate: boolean }) {
  const list = groups(p);
  if (list.length < 2) return null;
  return (
    <g pointerEvents="none">
      {list.map(({ kind, units }) => {
        const gap = Math.min(0.52, p.aisle / 3);
        const x = Math.min(...units.map((t) => t.x - t.w / 2)) - gap,
          y = Math.min(...units.map((t) => t.y - t.h / 2)) - gap;
        const right = Math.max(...units.map((t) => t.x + t.w / 2)) + gap,
          bottom = Math.max(...units.map((t) => t.y + t.h / 2)) + gap;
        // A moved or locked unit can break a strip. In that case outline each unit.
        const mixed = list.some(
          (other) =>
            other.kind !== kind &&
            other.units.some(
              (t) =>
                t.x + t.w / 2 > x &&
                t.x - t.w / 2 < right &&
                t.y + t.h / 2 > y &&
                t.y - t.h / 2 < bottom,
            ),
        );
        return (
          <g
            key={kind}
            data-section={kind}
            fill={palette[kind]}
            fillOpacity={climate ? 0 : 0.065}
            stroke={palette[kind]}
            strokeOpacity=".62"
            strokeWidth=".075"
            strokeDasharray=".26 .17"
          >
            {mixed ? (
              units.map((t) => (
                <rect
                  key={t.id}
                  x={t.x - t.w / 2 - gap}
                  y={t.y - t.h / 2 - gap}
                  width={t.w + 2 * gap}
                  height={t.h + 2 * gap}
                  rx=".5"
                />
              ))
            ) : (
              <rect
                x={x}
                y={y}
                width={right - x}
                height={bottom - y}
                rx=".65"
              />
            )}
          </g>
        );
      })}
    </g>
  );
}
export function SectionKey({ p }: { p: Plan }) {
  const list = groups(p);
  const all = seats(p),
    cold = all.filter((s) => s.cold).length;
  const heaters = p.items.filter((t) => t.kind === "Heater").length;
  if (
    p.shape !== "Mixed" &&
    list.length <= 1 &&
    p.roof !== "Roofless" &&
    p.chairStock == null &&
    list.every((g) => supply(spec(p, g.kind)) == null)
  )
    return null;
  return (
    <div className="sectionKey">
      <div className="sectionChips">
        {p.shape === "Mixed" &&
          p.kinds
            ?.filter((k) => !list.some((g) => g.kind === k))
            .map((k) => (
              <span key={k} style={{ color: palette[k] }}>
                {k} ·{" "}
                {supply(spec(p, k)) === 0 ? "out of stock" : "none placed"}
              </span>
            ))}
        {list.map(({ kind, units }) => {
          const limit = supply(spec(p, kind));
          return (
            <span key={kind} style={{ color: palette[kind] }}>
              <i />
              {p.sectionNames?.[kind] || (kind === "Row" ? "Rows" : kind)}{" "}
              {units.length}
              {limit != null ? "/" + limit : ""} ·{" "}
              {units.reduce((n, t) => n + t.cap!, 0)} seats
            </span>
          );
        })}
        {p.chairStock != null && (
          <span>
            {all.length}/{p.chairStock} chairs
          </span>
        )}
      </div>
      {p.roof === "Roofless" && (
        <div className="heatLine">
          <b>Roofless</b> · {heaters}
          {p.heaterStock != null ? "/" + p.heaterStock : ""} heaters ·{" "}
          {all.length - cold} warm · {cold} cold
          <span title="Estimated coverage at each chair. Seats near entrances or in draughts stay cold.">
            Estimated radius {p.heaterRange ?? 6} m
          </span>
        </div>
      )}
    </div>
  );
}
function Stock({
  label,
  value,
  on,
  max = 500,
}: {
  label: string;
  value?: number;
  on: (value?: number) => void;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={0}
        max={max}
        step={1}
        placeholder="Auto"
        value={value ?? ""}
        onChange={(e) =>
          on(
            e.target.value === ""
              ? undefined
              : Math.max(0, Math.min(max, Math.round(+e.target.value))),
          )
        }
      />
    </label>
  );
}

export function Board({
  p,
  select,
  tool,
  chosen,
  onEdit,
  points = [],
  setPoints,
  climate = false,
  highlight = "",
  featured = [],
  publicPlan = false,
}: {
  p: Plan;
  select: (t: Item) => void;
  tool?: string;
  chosen?: string;
  onEdit?: (q: Plan) => void;
  points?: Point[];
  setPoints?: (a: Point[]) => void;
  climate?: boolean;
  highlight?: string;
  featured?: string[];
  publicPlan?: boolean;
}) {
  const [warning, Warn] = useState(""),
    timer = useRef<any>(null);
  function bounce(reason: string) {
    Warn(reason);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => Warn(""), 3000);
  }
  const [ghost, Ghost] = useState<Item>();
  const shown = p.items.map((t) => (ghost?.id === t.id ? ghost : t));
  const invalid = ghost && !fits(p, ghost);
  function drop(cancel = false) {
    const d = drag.current;
    drag.current = null;
    Ghost(undefined);
    if (!d?.next || cancel) return;
    if (d.next.kind === "Heater") d.next.pinned = true;
    if (!fits(p, d.next))
      return bounce(
        "Moved back · collision, restricted space or insufficient aisle",
      );
    const q = { ...p, items: p.items.map((t) => (t.id === d.id ? d.next : t)) };
    const bad =
      errors(q).find((e) => /entrance on/.test(e)) ||
      (!errors(q).length && routeError(q));
    if (bad) return bounce("Moved back · " + bad);
    onEdit?.(q);
  }
  const ref = useRef<SVGSVGElement>(null),
    drag = useRef<any>(null);
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 }),
    [big, setBig] = useState(false);
  const all = seats(ghost?.kind === "Heater" ? { ...p, items: shown } : p),
    taken = new Map(p.guests.filter((g) => g.seat).map((g) => [g.seat, g]));
  const wh = p.width,
    ht = p.height,
    pad = 1;
  const coords = (e: React.PointerEvent) =>
    new DOMPoint(e.clientX, e.clientY).matrixTransform(
      ref.current!.getScreenCTM()!.inverse(),
    );
  function down(e: React.PointerEvent, t?: Item) {
    e.stopPropagation();
    const a = coords(e);
    if (onEdit && tool === "Swap") {
      if (t) select(t);
      return;
    }
    if (onEdit && tool === "Boundary") {
      setPoints?.([
        ...points,
        {
          x: Math.min(wh, Math.max(0, a.x)),
          y: Math.min(ht, Math.max(0, a.y)),
        },
      ]);
      return;
    }
    if (onEdit && tool !== "Select") {
      const o = chairs.includes(tool!)
        ? makeUnit(p, tool!, a.x, a.y)
        : item(tool!, a.x, a.y);
      if (o.kind === "Heater") {
        o.w = 0.5;
        o.h = 0.5;
        o.pinned = true;
      }
      if (o.kind === "Entrance")
        o.y = o.y > p.height / 2 ? p.height - o.h / 2 : o.h / 2;
      if (!fits(p, o))
        return bounce("No room here · choose a clear spot inside the venue");
      if (o.cap) o.id = nextId(p.items, tool!);
      const draft = { ...p, items: [...p.items, o] };
      const stock = stockErrors(draft)[0];
      if (stock) return bounce(stock);
      onEdit(draft);
      select(o);
      return;
    }
    if (t) {
      select(t);
      if (!onEdit || t.lock) return;
    }
    if (!t && zoom === 1) return;
    drag.current = { id: t?.id, dx: a.x - (t?.x || 0), dy: a.y - (t?.y || 0) };
    ref.current!.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const a = coords(e);
    if (d.id) {
      const t = p.items.find((o) => o.id === d.id)!;
      d.next = {
        ...t,
        x: +(a.x - d.dx).toFixed(2),
        y: +(a.y - d.dy).toFixed(2),
      };
      Ghost(d.next);
    } else setPan({ x: pan.x + d.dx - a.x, y: pan.y + d.dy - a.y });
  }
  const poly = (b: Point[]) => b.map((o) => o.x + "," + o.y).join(" ");
  const entry = p.items.find((t) => t.kind === "Entrance"),
    stage = p.items.find((t) => t.kind === "Stage");
  const aisle =
    entry &&
    stage &&
    Math.abs(entry.x - stage.x) < 0.1 &&
    entry.y > stage.y &&
    !p.items.some(
      (t) =>
        (t.cap || t.kind === "Heater") &&
        Math.abs(t.x - entry.x) < t.w / 2 + 1.31,
    );
  const rim =
    p.border.length === 4 &&
    p.border.every(
      (v, i) =>
        v.x === rectangle(wh, ht)[i].x && v.y === rectangle(wh, ht)[i].y,
    );
  const fit = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  return (
    <div className={"map " + (big ? "big" : "")}>
      {warning && (
        <span className="bounce" role="alert">
          {warning}
        </span>
      )}
      {onEdit && (
        <span className="measure">
          {wh} × {ht} m · {+(wh * ht).toFixed(1)} m² bounds
        </span>
      )}
      <svg
        className="floor"
        ref={ref}
        role="img"
        aria-label="Interactive seating plan"
        style={{
          aspectRatio: wh + "/" + ht,
          cursor:
            tool && tool !== "Select" ? "crosshair" : zoom > 1 ? "grab" : "",
        }}
        viewBox={[
          (wh - (wh + pad * 2) / zoom) / 2 + pan.x,
          (ht - (ht + pad * 2) / zoom) / 2 + pan.y,
          (wh + pad * 2) / zoom,
          (ht + pad * 2) / zoom,
        ].join(" ")}
        onPointerDown={(e) => down(e)}
        onPointerMove={move}
        onPointerUp={() => drop()}
        onPointerCancel={() => drop(true)}
      >
        <defs>
          <pattern id="dots" width="1" height="1" patternUnits="userSpaceOnUse">
            <circle cx=".5" cy=".5" r=".037" fill="#dfd4c5" />
          </pattern>
          <pattern
            id="rug"
            width="1.3"
            height="1.3"
            patternUnits="userSpaceOnUse"
          >
            <rect width="1.3" height="1.3" fill="#fbece6" />
            <path
              d="M.65 0L1.3 .65 .65 1.3 0 .65Z"
              fill="none"
              stroke="#efd4c6"
              strokeWidth=".05"
            />
            <circle cx=".65" cy=".65" r=".085" fill="#e5b7a6" />
          </pattern>
          <clipPath id="venue">
            <polygon points={poly(p.border)} />
          </clipPath>
          <g id="flowers">
            <Bouquet />
          </g>
        </defs>
        <g clipPath="url(#venue)">
          <polygon
            points={poly(p.border)}
            fill={climate && p.roof === "Roofless" ? "#dcecf9" : "#fffdf8"}
          />
          <polygon points={poly(p.border)} fill="url(#dots)" />
          {p.photo && (
            <image
              href={p.photo}
              width={wh}
              height={ht}
              opacity=".42"
              preserveAspectRatio="none"
            />
          )}
          {climate && p.roof === "Roofless" && (
            <g pointerEvents="none">
              {shown
                .filter((t) => t.kind === "Heater")
                .map((t) => (
                  <circle
                    key={t.id}
                    cx={t.x}
                    cy={t.y}
                    r={p.heaterRange ?? 6}
                    fill="#ffca65"
                    fillOpacity=".32"
                    stroke="#bb7927"
                    strokeOpacity=".52"
                    strokeWidth=".066"
                  />
                ))}
            </g>
          )}
          <Bands p={p} climate={climate} />
          {aisle && (
            <g>
              <rect
                x={entry!.x - 1.31}
                width="2.62"
                y={stage!.y}
                height={entry!.y - stage!.y}
                fill="url(#rug)"
                stroke="#edc7b6"
                strokeWidth=".09"
              />
              {[-1, 1].map((k) => (
                <path
                  key={k}
                  d={
                    "M" +
                    (entry!.x + k * 1.06) +
                    " " +
                    stage!.y +
                    "V" +
                    entry!.y
                  }
                  stroke="#fffdf7"
                  strokeWidth=".09"
                />
              ))}
            </g>
          )}
        </g>
        {rim ? (
          <rect
            width={wh}
            height={ht}
            rx=".7"
            fill="none"
            stroke="#cbb794"
            strokeWidth=".135"
          />
        ) : (
          <polygon
            points={poly(p.border)}
            fill="none"
            stroke="#cbb794"
            strokeWidth=".135"
          />
        )}
        {rim &&
          wh >= 20 &&
          [0, wh].flatMap((x) =>
            [0, ht].map((y) => (
              <g
                key={x + "-" + y}
                transform={
                  "translate(" +
                  x +
                  " " +
                  y +
                  ") scale(" +
                  (x ? -1 : 1) +
                  " " +
                  (y ? -1 : 1) +
                  ")"
                }
                pointerEvents="none"
              >
                <path
                  d="M.4 3V.4H3M.8 2.3Q.8 .8 2.3 .8"
                  stroke="#bd965c"
                  fill="none"
                  strokeWidth=".06"
                />
                <use
                  href="#flowers"
                  transform="translate(.52 .52) scale(.58)"
                />
              </g>
            )),
          )}
        {p.items
          .map((t) => (ghost?.id === t.id ? ghost : t))
          .filter(
            (t) =>
              !t.cap &&
              t.kind !== "Heater" &&
              !(
                p.roof === "Roofless" &&
                ["Heating", "Sunlight"].includes(t.kind)
              ),
          )
          .map((t) => (
            <g
              key={t.id}
              transform={"translate(" + t.x + " " + t.y + ")"}
              onPointerDown={onEdit ? (e) => down(e, t) : undefined}
              style={{ cursor: onEdit ? "move" : undefined }}
            >
              <rect
                x={-t.w / 2}
                y={-t.h / 2}
                width={t.w}
                height={t.h}
                rx=".26"
                strokeWidth=".1"
                stroke={
                  chosen === t.id
                    ? "#991848"
                    : t.kind === "Stage"
                      ? "#bc9350"
                      : t.kind === "Entrance"
                        ? "#dcc3ad"
                        : "#918b80"
                }
                fill={
                  t.kind === "Stage"
                    ? "#fbead1"
                    : t.kind === "Entrance"
                      ? "#fffcf6"
                      : t.kind === "Draught"
                        ? "#b1d8ef77"
                        : t.kind === "Aisle"
                          ? "#e9e3da77"
                          : ["Heating", "Sunlight"].includes(t.kind)
                            ? "#ffd28066"
                            : "#d8cec0"
                }
              />
              {t.kind === "Stage" && (
                <g>
                  <rect
                    x={-t.w / 2 + 0.24}
                    y={-t.h / 2 + 0.2}
                    width={Math.max(0, t.w - 0.48)}
                    height={Math.max(0, t.h - 0.4)}
                    rx=".2"
                    fill="none"
                    stroke="#ceaa71"
                    strokeWidth=".055"
                  />
                  {[-1, 1].map((k) => (
                    <g
                      key={k}
                      transform={
                        "scale(" +
                        k +
                        " 1) translate(" +
                        (t.w / 2 - 0.4) +
                        " 0)"
                      }
                    >
                      <use href="#flowers" />
                      <use
                        href="#flowers"
                        transform="translate(-1.43 -.56) scale(.62)"
                      />
                      <use
                        href="#flowers"
                        transform="translate(-2.54 -.79) scale(.4)"
                      />
                    </g>
                  ))}
                </g>
              )}
              <text
                textAnchor="middle"
                dy=".35em"
                fontSize={Math.min(
                  t.h * 0.56,
                  t.w / (t.kind.length * 0.89),
                  0.9,
                )}
                fontWeight="700"
                letterSpacing=".09"
                fill="#795331"
              >
                {t.kind === "Stage"
                  ? "✦  STAGE  ✦"
                  : t.kind === "Entrance"
                    ? "↑ ENTRY"
                    : t.kind.toUpperCase()}
              </text>
            </g>
          ))}
        {shown
          .filter((t) => t.kind === "Heater")
          .map((t) => (
            <g
              className="heater"
              role={onEdit ? "button" : undefined}
              aria-label={
                onEdit
                  ? "Heater " +
                    (p.items
                      .filter((i) => i.kind === "Heater")
                      .findIndex((i) => i.id === t.id) +
                      1)
                  : undefined
              }
              tabIndex={onEdit ? 0 : undefined}
              style={{ cursor: onEdit ? "grab" : "default" }}
              onPointerDown={onEdit ? (e) => down(e, t) : undefined}
              onKeyDown={(e) => {
                if (onEdit && e.key === "Enter") select(t);
              }}
              key={t.id}
              transform={"translate(" + t.x + " " + t.y + ")"}
            >
              <title>
                {t.pinned ? "Placed" : "Auto"} heater · {p.heaterRange ?? 6} m
                estimated radius
              </title>
              {onEdit && (
                <circle
                  r=".78"
                  fill="transparent"
                  stroke={chosen === t.id ? "#8a173c" : "transparent"}
                  strokeWidth=".12"
                />
              )}
              <circle
                r=".49"
                fill={t.pinned ? "#853651" : "#b94719"}
                stroke="#fff8ec"
                strokeWidth=".095"
              />
              <path
                d="M-.19 .22q.1-.11 0-.22t0-.22 M0 .22q.1-.11 0-.22t0-.22 M.19 .22q.1-.11 0-.22t0-.22"
                fill="none"
                stroke="white"
                strokeLinecap="round"
                strokeWidth=".077"
              />
            </g>
          ))}
        {tables(p).map((original) => {
          const t = ghost?.id === original.id ? ghost : original;
          const slots = all.filter((s) => s.t === original),
            occ = slots.filter((s) => taken.has(s.id)).length,
            isHeld = !publicPlan && slots.some(reserved),
            round = t.kind === "Round",
            row = t.kind === "Row",
            r = Math.min(t.w, t.h) * 0.325;
          return (
            <g
              key={t.id}
              transform={"translate(" + t.x + " " + t.y + ")"}
              className="table"
              onPointerDown={(e) => down(e, t)}
              onKeyDown={(e) => {
                if (e.key === "Enter") select(t);
              }}
              tabIndex={0}
              role="button"
              aria-label={t.id + " " + occ + " seated"}
            >
              <title>
                {t.id} · {occ} of {t.cap} seated ·{" "}
                {p.roof === "Roofless"
                  ? slots.filter((s) => !s.cold).length + " warm"
                  : slots[0].cold
                    ? "Draught zone"
                    : slots[0].heat
                      ? "Heated"
                      : "Sheltered"}
                {t.accessible ? " · Accessible" : ""}
              </title>
              <rect
                x={-t.w / 2}
                y={-t.h / 2}
                width={t.w}
                height={t.h}
                fill={
                  chosen === t.id ||
                  highlight === t.id ||
                  featured.includes(t.id)
                    ? "#f5d5d9"
                    : "transparent"
                }
                rx=".5"
                stroke={
                  chosen === t.id ||
                  highlight === t.id ||
                  featured.includes(t.id)
                    ? "#982647"
                    : "none"
                }
                strokeWidth=".13"
              />
              {climate && p.roof !== "Roofless" && (
                <rect
                  rx=".8"
                  x={-t.w / 2 - 0.35}
                  y={-t.h / 2 - 0.35}
                  width={t.w + 0.7}
                  height={t.h + 0.7}
                  fill={
                    slots[0].cold
                      ? "#bde1fa99"
                      : slots[0].heat
                        ? "#fedf8f99"
                        : "#e1f4db99"
                  }
                />
              )}
              {onEdit && (
                <rect
                  x={-(t.w + p.aisle) / 2}
                  y={-(t.h + p.aisle) / 2}
                  width={t.w + p.aisle}
                  height={t.h + p.aisle}
                  rx=".4"
                  fill="#439b8407"
                  stroke="#86a397"
                  strokeWidth=".06"
                  strokeDasharray=".16 .16"
                  pointerEvents="none"
                />
              )}
              {!row && (
                <rect
                  className="top"
                  x={-(t.w - 1.6) / 2}
                  y={-(t.h - 1.6) / 2}
                  width={t.w - 1.6}
                  height={t.h - 1.6}
                  rx={round ? r : 0.24}
                  fill={isHeld ? "#fff0cf" : occ ? "#f8e2e6" : "#f3eee6"}
                  stroke={isHeld ? "#d3a34c" : occ ? "#b35870" : "#c8bba9"}
                  strokeWidth=".078"
                />
              )}
              <text
                y={row ? -0.52 : Math.min(0.28, (t.h - 1.6) * 0.14)}
                fontSize={
                  row
                    ? 0.48
                    : Math.min(0.82, (t.w - 1.6) * 0.4, (t.h - 1.6) * 0.52)
                }
                fontWeight="700"
                fill={occ ? "#79243e" : "#645244"}
                textAnchor="middle"
              >
                {t.id}
              </text>
              {slots.map((s, i) => {
                const g = taken.get(s.id),
                  c =
                    climate && p.roof === "Roofless"
                      ? s.cold
                        ? "#3774ab"
                        : "#e79822"
                      : g
                        ? "#982f50"
                        : s.access
                          ? "#358877"
                          : !publicPlan && reserved(s)
                            ? "#e4a647"
                            : "#fffdfa";
                return (
                  <g
                    key={i}
                    transform={
                      "translate(" +
                      (s.x - original.x) +
                      " " +
                      (s.y - original.y) +
                      ")"
                    }
                  >
                    <title>
                      {g?.name ||
                        (!publicPlan &&
                          (s.owner
                            ? "Reserved"
                            : s.senior
                              ? "Senior reservation"
                              : s.hold)) ||
                        "Available"}{" "}
                      · {s.id} ·{" "}
                      {s.cold ? "Cold" : s.heat ? "Warm" : "Sheltered"}
                    </title>
                    <rect
                      width=".55"
                      height=".55"
                      x="-.275"
                      y="-.275"
                      rx=".19"
                      fill={c}
                      stroke={c === "#fffdfa" ? "#bfaf9b" : c}
                      strokeWidth=".095"
                      transform={"rotate(" + s.rotation + ")"}
                    />
                    {s.access && <circle r=".18" fill="white" />}
                    {climate && p.roof === "Roofless" && g && (
                      <circle r=".13" fill="#552039" />
                    )}
                  </g>
                );
              })}
              {t.accessible && (
                <g
                  transform={
                    "translate(" +
                    (t.w / 2 + 0.13) +
                    " " +
                    (-t.h / 2 + 0.12) +
                    ")"
                  }
                >
                  <circle r=".5" fill="#247d72" />
                  <path
                    d="M-.18 -.04a.24 .24 0 1 0 .35 .23M-.1 -.2L0 .05H.17L.27 .26"
                    fill="none"
                    stroke="white"
                    strokeWidth=".076"
                  />
                  <circle cx="-.11" cy="-.27" r=".081" fill="white" />
                </g>
              )}
              {t.lock && (
                <text y="1" x="-.2" fontSize=".65">
                  ♦
                </text>
              )}
            </g>
          );
        })}
        {ghost && (
          <rect
            x={ghost.x - ghost.w / 2}
            y={ghost.y - ghost.h / 2}
            width={ghost.w}
            height={ghost.h}
            fill={invalid ? "#c00b" : "#009e6722"}
            stroke={invalid ? "#bf2443" : "#18704e"}
            strokeWidth=".15"
            pointerEvents="none"
          />
        )}
        {!!points.length && (
          <g>
            <polyline
              points={poly(points)}
              fill="#9e214222"
              stroke="#a12b56"
              strokeWidth=".16"
            />
            {points.map((v, i) => (
              <circle key={i} cx={v.x} cy={v.y} r=".25" fill="#922448" />
            ))}
          </g>
        )}
      </svg>
      <div className="zoom">
        <button
          title="Zoom out"
          onClick={() => (zoom <= 1.25 ? fit() : setZoom(zoom - 0.25))}
        >
          <Minus />
        </button>
        <button onClick={fit} title="Fit venue">
          {Math.round(zoom * 100)}%
        </button>
        <button
          title="Zoom in"
          onClick={() => setZoom(Math.min(5, zoom + 0.25))}
        >
          <Plus />
        </button>
        <button title="Expand plan" onClick={() => setBig(!big)}>
          {big ? <Scan /> : <Maximize />}
        </button>
      </div>
    </div>
  );
}
export function Field({
  label,
  value,
  on,
  min = 1,
  max = 1000,
  options,
  type = "number",
  step = 0.1,
}: {
  label: string;
  value: any;
  on: (v: any) => void;
  min?: number;
  max?: number;
  options?: string[];
  type?: string;
  step?: number;
}) {
  const [draft, D] = useState<string | null>(null);
  return (
    <label>
      {label}
      {options ? (
        <select
          aria-label={label}
          value={value}
          onChange={(e) => on(e.target.value)}
        >
          {options.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          value={draft ?? value ?? ""}
          onBlur={() => D(null)}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const v = e.target.value;
            if (type !== "number") return on(v);
            D(v);
            if (v !== "")
              on(
                Math.max(min, Math.min(max, step === 1 ? Math.round(+v) : +v)),
              );
          }}
        />
      )}
    </label>
  );
}
export function Sizing({
  kind,
  value,
  on,
  individual = false,
  section = false,
}: {
  kind: string;
  value: Spec;
  on: (x: Spec) => void;
  individual?: boolean;
  section?: boolean;
}) {
  const [mode, Mode] = useState(value.mode);
  const s = individual ? { ...value, mode } : value;
  const f = individual ? { ...size(kind, s), cap: value.n } : size(kind, s),
    row = kind === "Row",
    rect = kind === "Rectangle";
  const change = (v: Partial<Spec>) => on({ ...s, ...v });
  const real = asSpec({ ...item(kind, 0, 0), ...f });
  return (
    <div className="sizing stack">
      <div className="line">
        <b>{row ? "Chair row" : kind + " table"}</b>
        <div className="grow" />
        <select
          aria-label={kind + " size by"}
          value={s.mode}
          onChange={(e) => {
            const mode = e.target.value as Spec["mode"];
            Mode(mode);
            on({ ...s, ...real, quantity: s.quantity, mode });
          }}
        >
          <option value="Seats">By seats</option>
          <option value="Dimensions">By size</option>
        </select>
      </div>
      <div className="pair">
        {s.mode === "Seats" ? (
          <Field
            label={row ? "Chairs per row" : "Seats per table"}
            step={1}
            max={60}
            value={s.n}
            on={(n) => change({ n })}
          />
        ) : (
          <>
            <Field
              label={
                (kind === "Round"
                  ? "Diameter"
                  : kind === "Square"
                    ? "Side"
                    : "Length") + " (m)"
              }
              min={row ? 0.65 : 0.8}
              max={40}
              step={0.05}
              value={s.length}
              on={(length) => change({ length })}
            />
            {rect && (
              <Field
                label="Depth (m)"
                min={0.8}
                max={12}
                value={s.depth}
                on={(depth) => change({ depth })}
              />
            )}
          </>
        )}
        {!individual && !section && (
          <Stock
            label={row ? "Rows available" : kind + " tables available"}
            value={supply(s)}
            on={(v) => change({ quantity: v ?? 0, limited: v != null })}
          />
        )}
      </div>
      <small>
        {f.cap} places ·{" "}
        {row
          ? "Row"
          : kind === "Round"
            ? "Ø " + real.length + " m"
            : real.length + " × " + real.depth + " m"}{" "}
        · {+f.w.toFixed(2)} × {+f.h.toFixed(2)} m occupied
      </small>
    </div>
  );
}
function SpaceGuide({ aisle }: { aisle: number }) {
  const w = aisle + 2.6;
  return (
    <svg
      viewBox={"0 0 " + w + " 2.4"}
      role="img"
      aria-label="Two seated guests and the clear aisle between them"
    >
      {[false, true].map((i) => (
        <g
          key={String(i)}
          transform={i ? "translate(" + w + " 0) scale(-1 1)" : ""}
        >
          <rect
            x="0"
            y=".46"
            width=".5"
            height="1.45"
            fill="#eadcc9"
            rx=".06"
          />
          {[0.84, 1.49].map((y) => (
            <g key={y}>
              <rect
                x=".5"
                width=".8"
                y={y - 0.325}
                height=".65"
                stroke="#bd8895"
                strokeDasharray=".04 .04"
                strokeWidth=".015"
                fill="#f9e8eb"
              />
              <ellipse cx=".92" cy={y} rx=".17" ry=".25" fill="#9a3454" />
              <circle cx=".86" cy={y} r=".13" fill="#522439" />
            </g>
          ))}
        </g>
      ))}
      <rect x="1.3" width={aisle} y=".46" height="1.45" fill="#def1e9" />
      <path
        d={"M1.34 .85v.3m0 -.15h" + (aisle - 0.08) + "m0 -.15v.3"}
        stroke="#307864"
        strokeWidth=".022"
      />
      <g fontSize=".18" textAnchor="middle" fontWeight="600" fill="#674556">
        <text x=".9" y=".3">
          0.80 m
        </text>
        <text x={w - 0.9} y=".3">
          0.80 m
        </text>
        <text x={w / 2} y="1.45" fill="#1f6651">
          {aisle} m
        </text>
        <text x={w / 2} y="2.22">
          Clear aisle
        </text>
      </g>
    </svg>
  );
}
export function Furniture({
  p,
  patch,
}: {
  p: Plan;
  patch: (q: Partial<Plan>) => void;
}) {
  const kinds =
    p.shape === "Mixed"
      ? p.kinds || ["Round", p.right]
      : p.shape === "Auto"
        ? chairs
        : [p.shape];
  const available = kinds.map(
    (k) => (supply(spec(p, k)) ?? Infinity) * size(k, spec(p, k)).cap,
  );
  const ceiling = Math.min(
    p.chairStock ?? Infinity,
    p.shape === "Auto"
      ? Math.max(...available)
      : available.reduce((n, v) => n + v, 0),
  );
  return (
    <div className="stack">
      <div className="pair">
        <Field
          label="Venue roof"
          options={["Roofed", "Roofless"]}
          value={p.roof ?? "Roofed"}
          on={(roof) => patch({ roof })}
        />
        <Stock
          label="Chairs available"
          max={1000}
          value={p.chairStock}
          on={(chairStock) => patch({ chairStock })}
        />
      </div>
      {p.roof === "Roofless" && (
        <div className="winter stack">
          <b>Outdoor heating</b>
          <small>
            The entire venue starts cold. Heaters are placed automatically in
            clear spaces. Draughts and seats near entrances stay cold.
          </small>
          <div className="pair">
            <Stock
              label="Heaters available"
              value={p.heaterStock}
              on={(heaterStock) => patch({ heaterStock })}
            />
            <Field
              label="Heat radius (m)"
              value={p.heaterRange ?? 6}
              min={1}
              max={20}
              on={(heaterRange) => patch({ heaterRange })}
            />
          </div>
          <small>
            Coverage is an estimate. Confirm placement and clearances with the
            venue and heater supplier.
          </small>
        </div>
      )}
      <Field
        label="Seating arrangement"
        options={["Round", "Square", "Rectangle", "Row", "Mixed", "Auto"]}
        value={p.shape}
        on={(shape) => patch({ shape, kinds: p.kinds || ["Round", "Row"] })}
      />
      {p.shape === "Mixed" && (
        <div className="line wrap">
          {chairs.map((k) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={kinds.includes(k)}
                disabled={kinds.includes(k) && kinds.length === 1}
                onChange={(e) =>
                  patch({
                    kinds: e.target.checked
                      ? [...kinds, k]
                      : kinds.filter((v) => v !== k),
                  })
                }
              />
              {k === "Row" ? "Chair rows" : k}
            </label>
          ))}
        </div>
      )}
      {p.shape === "Mixed" && (
        <>
          <Field
            label="Section direction"
            value={p.direction ?? "Best fit"}
            options={["Best fit", "Front to back", "Left to right"]}
            on={(direction) => patch({ direction })}
          />
          <small>
            One section per style. Use the arrows to change their order.
          </small>
        </>
      )}
      <b>Tent house inventory</b>
      {p.shape !== "Mixed" && (
        <small>
          Choose Mixed for separate sections of tables and chair rows.
        </small>
      )}
      <small>
        Enter available quantities. Leave blank for automatic supply or enter 0
        for none. Chairs are shared across all sections.
      </small>
      <small>
        {p.shape === "Auto" ? "Compare one style at a time. " : ""}Allow 0.65 m
        across per person and 0.80 m behind each table edge for seating. Aisles
        are additional. Rectangular tables seat both long sides.
      </small>
      {kinds.map((k, i) => (
        <div key={k} className="unitSpec">
          {p.shape === "Mixed" && (
            <div className="line sectionIndex" style={{ color: palette[k] }}>
              <b>
                Section {String.fromCharCode(65 + i)} ·{" "}
                {k === "Row" ? "Chair rows" : k}
              </b>
              <div className="grow" />
              {[-1, 1].map((d) => (
                <button
                  key={d}
                  disabled={!kinds[i + d]}
                  aria-label={"Move " + k + (d < 0 ? " earlier" : " later")}
                  onClick={() => {
                    const order = [...kinds];
                    [order[i], order[i + d]] = [order[i + d], order[i]];
                    patch({ kinds: order });
                  }}
                >
                  {d < 0 ? "↑" : "↓"}
                </button>
              ))}
            </div>
          )}
          <Sizing
            key={k}
            kind={k}
            value={spec(p, k)}
            on={(v) => patch({ specs: { ...p.specs, [k]: v } })}
          />
        </div>
      ))}
      {Number.isFinite(ceiling) && (
        <div role="status" className={ceiling < p.count ? "warn" : "stockOk"}>
          Stock covers up to {ceiling} places before layout checks.{" "}
          {ceiling < p.count && <b>Short by {p.count - ceiling}.</b>}
        </div>
      )}
      <div className="pair">
        <Field
          label="Aisle width (m)"
          min={1.2}
          max={5}
          value={p.aisle}
          on={(aisle) => patch({ aisle })}
        />
        <Field
          label="Wheelchair places"
          min={0}
          step={1}
          value={p.access}
          on={(access) => patch({ access })}
        />
      </div>
    </div>
  );
}
function SectionPanel({
  p,
  kind,
  choose,
  run,
  close,
}: {
  p: Plan;
  kind: string;
  choose: (k: string) => void;
  run: (edit: (p: Plan) => void) => void;
  close: () => void;
}) {
  const all = sectionKinds(p),
    other = all.filter((k) => k !== kind),
    items = tables(p).filter((t) => t.kind === kind);
  const [target, Target] = useState(other[0] || ""),
    [name, Name] = useState(p.sectionNames?.[kind] || kind),
    [n, N] = useState(items.length),
    [style, Style] = useState<Spec>();
  const swap = other.includes(target) ? target : other[0];
  return (
    <div className="stack sectionTools">
      <div className="line">
        <h3>Sections</h3>
        <div className="grow" />
        <button onClick={close}>Done</button>
      </div>
      <div className="sectionPicker">
        {all.map((k) => (
          <button
            className={k === kind ? "on" : ""}
            key={k}
            onClick={() => choose(k)}
          >
            {p.sectionNames?.[k] || k}
          </button>
        ))}
      </div>
      <small>
        {kind} · {items.length} units · {items.reduce((n, t) => n + t.cap!, 0)}{" "}
        seats
      </small>
      {other.length > 0 && (
        <div className="swapBox">
          <Field
            label="Swap section with"
            options={other}
            value={swap}
            on={Target}
          />
          <button
            className="tint"
            onClick={() => run((q) => swapSections(q, kind, swap))}
          >
            Swap sections
          </button>
        </div>
      )}
      <div className="pair">
        <Field label="Section name" type="text" value={name} on={Name} />
        <Field
          label="Units in section"
          min={1}
          step={1}
          max={500}
          value={n}
          on={N}
        />
      </div>
      <Sizing section kind={kind} value={style || spec(p, kind)} on={Style} />
      <small>
        Changing size applies it to every unit here. Other sections stay in
        place. Generate layout uses the available stock again.
      </small>
      <button
        className="primary"
        onClick={() => run((q) => editSection(q, kind, name, n, style))}
      >
        Apply section changes
      </button>
      <b>Move section · 0.5 m</b>
      <div className="sectionPicker">
        {["Left", "Up", "Down", "Right"].map((dir, i) => (
          <button
            key={dir}
            aria-label={"Move section " + dir.toLowerCase()}
            onClick={() =>
              run((q) =>
                moveSection(
                  q,
                  kind,
                  [-0.5, 0, 0, 0.5][i],
                  [0, -0.5, 0.5, 0][i],
                ),
              )
            }
          >
            {["←", "↑", "↓", "→"][i]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Editor({
  initial,
  describe,
  review,
  cancel,
}: {
  initial: Plan;
  describe?: (text: string, p: Plan) => Promise<Command[]>;
  review: (p: Plan) => void;
  cancel: () => void;
}) {
  const [p, set] = useState(initial),
    [tool, T] = useState("Select"),
    [id, I] = useState(""),
    [pts, P] = useState<Point[]>([]),
    [undo, U] = useState<Plan[]>([]),
    [climate, C] = useState(initial.roof === "Roofless");
  const [section, Section] = useState(""),
    [feedback, Feedback] = useState(""),
    [revision, Revision] = useState(0);
  const tools = useRef<HTMLElement>(null);
  const s = p.items.find((o) => o.id === id),
    err = errors(p);
  const [prompt, Prompt] = useState(""),
    [note, Note] = useState(""),
    [wait, Wait] = useState(false);
  function chooseSection(k: string) {
    Section(k);
    I("");
    T("Select");
    P([]);
    Feedback("");
    tools.current?.scrollTo(0, 0);
  }
  function run(edit: (q: Plan) => void, heat = true) {
    try {
      const q = structuredClone(p);
      edit(q);
      if (heat) planHeat(q);
      const bad = errors(q)[0] || routeError(q) || reservationErrors(q)[0];
      if (bad) throw Error(bad);
      update(q, false);
      Revision((r) => r + 1);
      Feedback("");
      return true;
    } catch (e) {
      Feedback(e instanceof Error ? e.message : String(e));
      return false;
    }
  }
  function pick(t: Item) {
    tools.current?.scrollTo(0, 0);
    if (tool === "Swap") {
      if (t.lock) {
        Feedback("Unlock the element first.");
        return;
      }
      if (!s) {
        I(t.id);
        Feedback("");
        return;
      }
      if (s.id === t.id) {
        I("");
        return;
      }
      if (
        run(
          (q) => swapElements(q, s.id, t.id),
          s.kind !== "Heater" && t.kind !== "Heater",
        )
      ) {
        I("");
        T("Select");
      }
      return;
    }
    I(t.id);
    T("Select");
    Section("");
    Feedback("");
  }
  async function apply() {
    Wait(true);
    try {
      const cmds = describe ? await describe(prompt, p) : interpret(prompt);
      const q = applyCommands(p, cmds);
      update(q);
      I("");
      T("Select");
      Note(
        "Draft updated · " +
          cmds.map((c) => c.kind).join(", ") +
          ". Check the canvas before approval.",
      );
    } catch (e) {
      Note(String(e));
    } finally {
      Wait(false);
    }
  }
  function update(q: Partial<Plan>, reheat = true) {
    Feedback("");
    U((u) => [...u.slice(-24), p]);
    const next = { ...p, ...q };
    if (q.roof !== undefined && q.roof !== p.roof) C(q.roof === "Roofless");
    if (
      reheat &&
      (q.items ||
        q.border ||
        "roof" in q ||
        "heaterRange" in q ||
        "heaterStock" in q ||
        "aisle" in q)
    )
      planHeat(next);
    set(next);
  }
  function change(q: Partial<Item>) {
    if (s?.kind === "Heater") {
      if ("lock" in q) {
        update(
          {
            items: p.items.map((t) =>
              t === s ? { ...t, ...q, pinned: true } : t,
            ),
          },
          false,
        );
        return;
      }
      run(
        (a) =>
          Object.assign(
            a.items.find((t) => t.id === id)!,
            q,
            { pinned: true },
          ),
        false,
      );
      return;
    }
    update({ items: p.items.map((t) => (t === s ? { ...t, ...q } : t)) });
  }
  function reset() {
    const q = { ...p };
    basics(q);
    update(q);
    I("");
    P([]);
    T("Select");
  }
  function regenerate() {
    const q = { ...p };
    generate(q);
    update(q);
    I("");
    T("Select");
  }
  return (
    <div className="editor">
      <div className="line">
        <h2>Edit venue</h2>
        <div className="grow" />
        <button onClick={cancel}>Cancel</button>
        <button
          disabled={
            !!err.length || pts.length > 0 || !!reservationErrors(p).length
          }
          className="primary"
          onClick={() => review(p)}
        >
          Review layout
        </button>
      </div>
      <div className="editorgrid">
        <section className="panel">
          <div className="bar wrap">
            {[
              "Select",
              "Swap",
              "Boundary",
              ...(p.roof === "Roofless" ? ["Heater"] : []),
              ...chairs,
              ...facilities.filter(
                (k) =>
                  p.roof !== "Roofless" || !["Heating", "Sunlight"].includes(k),
              ),
            ].map((k) => (
              <button
                className={tool === k ? "on" : ""}
                key={k}
                onClick={() => {
                  T(k);
                  Section("");
                  Feedback("");
                  I(k === "Swap" && s && !s.lock ? s.id : "");
                  P([]);
                }}
              >
                {k}
              </button>
            ))}
            {!!tables(p).length && (
              <button
                className={section ? "on" : ""}
                onClick={() =>
                  chooseSection(
                    section ? "" : s?.cap ? s.kind : sectionKinds(p)[0],
                  )
                }
              >
                Sections
              </button>
            )}
          </div>
          {tool === "Swap" && (
            <div className="swapGuide">
              {" "}
              {s
                ? (s.cap ? s.id : s.kind) +
                  " selected · Choose a second element to swap."
                : "Choose two elements to swap positions."}
              <button
                onClick={() => {
                  I("");
                  T("Select");
                  Feedback("");
                }}
              >
                Cancel swap
              </button>
            </div>
          )}
          {feedback && (
            <div className="warn" role="alert">
              {feedback}
            </div>
          )}
          <Board
            p={p}
            select={pick}
            featured={
              section
                ? tables(p)
                    .filter((t) => t.kind === section)
                    .map((t) => t.id)
                : []
            }
            chosen={id}
            tool={tool}
            points={pts}
            setPoints={P}
            climate={climate}
            onEdit={(q) =>
              update(
                q,
                !q.items.some(
                  (t, i) => t.kind === "Heater" && t !== p.items[i],
                ),
              )
            }
          />
          <SectionKey p={p} />
          <div className="bar wrap">
            <button
              disabled={!undo.length}
              onClick={() => {
                const prev = undo.at(-1)!;
                set(prev);
                C(prev.roof === "Roofless");
                chooseSection("");
                U(undo.slice(0, -1));
                I("");
              }}
            >
              <Undo2 />
              Undo
            </button>
            <button onClick={() => C(!climate)}>
              <Wind />
              Climate
            </button>
            {tool === "Boundary" ? (
              <>
                <button
                  disabled={pts.length < 3}
                  onClick={() => {
                    update({ border: pts });
                    T("Select");
                    P([]);
                  }}
                >
                  Close boundary
                </button>
                <small>
                  Click corners in order. Remove objects outside the new
                  outline.
                </small>
              </>
            ) : (
              <small>
                {tool === "Select"
                  ? "Drag to move. Blue seats are cold and gold seats are warm outdoors."
                  : tool === "Swap"
                    ? "Use Select to return to dragging."
                    : "Click the plan to place a " + tool.toLowerCase() + "."}
              </small>
            )}
          </div>
        </section>
        <section className="panel controls" ref={tools}>
          {section && sectionKinds(p).includes(section) && (
            <SectionPanel
              key={section + revision}
              kind={section}
              p={p}
              run={run}
              choose={chooseSection}
              close={() => chooseSection("")}
            />
          )}
          {!section && (
            <>
              <details className="natural">
                <summary>✦ Describe your venue</summary>
                <div className="stack">
                  <small>
                    {describe
                      ? "AWS Bedrock when configured, otherwise local commands."
                      : "Local commands · Separate changes with commas."}{" "}
                    Reflows unlocked seating.
                  </small>
                  <textarea
                    rows={4}
                    aria-label="Venue description"
                    placeholder="Stage in the centre, wall behind it, restricted area 5 x 4 at top left"
                    value={prompt}
                    onChange={(e) => Prompt(e.target.value)}
                  />
                  <button
                    className="tint"
                    disabled={!prompt.trim() || wait}
                    onClick={apply}
                  >
                    {wait ? "Planning…" : "Apply description"}
                  </button>
                  {note && <small role="status">{note}</small>}
                </div>
              </details>
              {s && tool !== "Swap" ? (
                <>
                  <div className="line">
                    <h3>{s.cap ? s.id : s.kind}</h3>
                    <button
                      className={s.lock ? "on" : ""}
                      onClick={() => change({ lock: !s.lock })}
                    >
                      <LockKeyhole />
                      {s.lock ? "Unlock" : "Lock"}
                    </button>
                    <button
                      disabled={s.lock}
                      title="Remove"
                      onClick={() => {
                        update(
                          { items: p.items.filter((o) => o !== s) },
                          s.kind !== "Heater",
                        );
                        I("");
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                  {s.kind === "Heater" && (
                    <small>
                      Drag the heater to move it. Manually placed heaters stay
                      in position when generating a layout. The ring shows
                      estimated coverage.
                    </small>
                  )}
                  <fieldset disabled={s.lock} className="pair">
                    {(["x", "y", "w", "h"] as const)
                      .filter(
                        (k) =>
                          (!s.cap && s.kind !== "Heater") ||
                          k === "x" ||
                          k === "y",
                      )
                      .map((k, i) => (
                        <Field
                          key={k}
                          min={i < 2 ? 0 : 0.3}
                          label={
                            ["X (m)", "Y (m)", "Width (m)", "Depth (m)"][i]
                          }
                          value={+s[k].toFixed(2)}
                          on={(v) => change({ [k]: v })}
                        />
                      ))}
                    {s.cap && (
                      <>
                        <div style={{ gridColumn: "1/-1" }}>
                          <Sizing
                            individual
                            key={s.id}
                            kind={s.kind}
                            value={asSpec(s)}
                            on={(v) => change(size(s.kind, v))}
                          />
                        </div>
                        <Field
                          label="Reserved for"
                          options={["Open", ...p.categories]}
                          value={s.priority || "Open"}
                          on={(v) =>
                            change({ priority: v === "Open" ? "" : v })
                          }
                        />
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={!!s.accessible}
                            onChange={() =>
                              change({ accessible: !s.accessible })
                            }
                          />
                          Wheelchair place
                        </label>
                      </>
                    )}
                  </fieldset>
                  {s.cap && (
                    <button onClick={() => chooseSection(s.kind)}>
                      Edit {s.kind} section
                    </button>
                  )}
                  {s.kind === "Heater" && s.pinned && !s.lock && (
                    <button
                      onClick={() => {
                        update({ items: p.items.filter((t) => t !== s) });
                        I("");
                      }}
                    >
                      Return to auto placement
                    </button>
                  )}
                  <button onClick={() => I("")}>Back to venue</button>
                  <hr />
                </>
              ) : (
                <>
                  <h3>Venue size</h3>
                  <small>
                    Changing dimensions reflows unlocked seating. Dashed lines
                    include half the aisle on each side.
                  </small>
                  <details className="natural">
                    <summary>Space per person</summary>
                    <div className="stack">
                      <SpaceGuide aisle={p.aisle} />
                      <small>
                        Each place gets 0.65 m along the table and 0.80 m for a
                        seated guest. The clear lane is extra. Verify wheelchair
                        turning and exit space on site.
                      </small>
                    </div>
                  </details>
                  <div className="pair">
                    <Field
                      label="Width (m)"
                      min={6}
                      max={160}
                      value={p.width}
                      on={(width) => update(resize(p, width, p.height))}
                    />
                    <Field
                      label="Depth (m)"
                      min={6}
                      max={160}
                      value={p.height}
                      on={(height) => update(resize(p, p.width, height))}
                    />
                  </div>
                  <button onClick={reset}>
                    <RotateCcw />
                    Reset venue objects
                  </button>
                  <label className="btn">
                    <Upload />
                    {p.photo ? "Replace" : "Trace"} floor plan
                    <input
                      type="file"
                      hidden
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const i = new Image();
                        i.onload = () => {
                          const c = document.createElement("canvas");
                          c.width = 1200;
                          c.height = Math.min(
                            1500,
                            (1200 * i.height) / i.width,
                          );
                          c.getContext("2d")!.drawImage(
                            i,
                            0,
                            0,
                            c.width,
                            c.height,
                          );
                          update({ photo: c.toDataURL("image/jpeg", 0.7) });
                          URL.revokeObjectURL(i.src);
                        };
                        i.src = URL.createObjectURL(f);
                      }}
                    />
                  </label>
                  {p.photo && (
                    <button onClick={() => update({ photo: "" })}>
                      Remove image
                    </button>
                  )}
                  <hr />
                </>
              )}
              {p.roof === "Roofless" && (
                <button
                  onClick={() => {
                    update({
                      items: p.items.map((t) =>
                        t.kind === "Heater" && !t.lock
                          ? { ...t, pinned: false }
                          : t,
                      ),
                    });
                    I("");
                    C(true);
                  }}
                >
                  Reposition unlocked heaters
                </button>
              )}
              <h3>Auto layout</h3>
              <Furniture p={p} patch={update} />
              <button className="tint" onClick={regenerate}>
                <WandSparkles />
                Generate layout
              </button>
              <small>
                Replaces unlocked seating. Target {p.count} places. Verify
                routes and clearance on site.
              </small>
              <strong>
                {tables(p).length} units · {seats(p).length} seats
              </strong>
              {seats(p).length < p.count && (
                <div className="warn">
                  {p.count - seats(p).length} more places needed. Check stock,
                  aisle space and the section mix.
                </div>
              )}
            </>
          )}
          {!err.length && !!reservationErrors(p).length && (
            <div className="warn">
              {reservationErrors(p)[0]} Undo this change or update the
              reservation before approval.
            </div>
          )}
          {err.length > 0 && (
            <div className="warn">
              {err[0]}{" "}
              {err.length > 1 ? " + " + (err.length - 1) + " more" : ""}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
