import {
  Plan,
  item,
  generate,
  errors,
  resize,
  facilities,
  spec,
  chairs,
} from "./model";
export type Command = {
  kind: string;
  position?: string;
  quantity?: number;
  w?: number;
  h?: number;
  x?: number;
  y?: number;
};
export function interpret(text: string): Command[] {
  const result: Command[] = [];
  let str = text
    .toLowerCase()
    .replaceAll("×", "x")
    .replace(/(\d)\s*(metres?|meters?|m)\b/g, "$1");
  if (/\b(roofless|outdoors?|open[- ]air|no roof|without a roof)\b/.test(str))
    result.push({ kind: "Roofless" });
  else if (/\b(roofed|indoors?|covered venue)\b/.test(str))
    result.push({ kind: "Roofed" });
  str = str.replace(/\b(\d+)\s+heaters?\b/g, (_, n) => {
    result.push({ kind: "HeaterStock", quantity: +n });
    return "";
  });
  const room =
    str.match(
      /(?:room|venue|hall|space|canvas)\s*(?:is|of|measures|to|:)?\s*(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)/,
    ) ||
    str.match(
      /(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)\s*(?:hall|room|venue)/,
    );
  if (room) {
    result.push({ kind: "Venue", w: +room[1], h: +room[2] });
    str = str.replace(room[0], "");
  }
  const kinds: Record<string, string> = {
    stage: "Stage",
    mandap: "Stage",
    entrance: "Entrance",
    entry: "Entrance",
    exit: "Entrance",
    pillar: "Pillar",
    column: "Pillar",
    wall: "Wall",
    restricted: "Restricted",
    blocked: "Restricted",
    aisle: "Aisle",
    heating: "Heating",
    heater: "Heating",
    sunlight: "Sunlight",
    draft: "Draught",
    draught: "Draught",
  };
  for (const clause of str.split(/[,;\n]|\band\b|\bwith\b|\.\s+/)) {
    const match = clause.match(
      /\b(stage|mandap|entrance|entry|exit|pillar|column|wall|restricted|blocked|aisle|heating|heater|sunlight|draft|draught)\b/,
    );
    if (!match) continue;
    const kind = kinds[match[1]];
    const dim = clause.match(/(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)/),
      pos = clause.match(/x\s*=?\s*(\d+(?:\.\d+)?)\s+y\s*=?\s*(\d+(?:\.\d+)?)/);
    result.push({
      kind,
      position: clause,
      ...(dim ? { w: +dim[1], h: +dim[2] } : {}),
      ...(pos ? { x: +pos[1], y: +pos[2] } : {}),
    });
  }
  for (const m of str.matchAll(
    /\b(?:(\d+)\s+)?(rows? of chairs|chair rows?|chairs only|round tables?|rectangular tables?|square tables?)\b/g,
  )) {
    const k = m[2].startsWith("round")
      ? "Round"
      : m[2].startsWith("rectangular")
        ? "Rectangle"
        : m[2].startsWith("square")
          ? "Square"
          : "Row";
    result.push({ kind: k, quantity: m[1] ? +m[1] : undefined });
  }
  if (!result.length)
    throw Error(
      "Try “Stage in the centre, wall behind it, restricted zone 5 x 4 at top left”.",
    );
  return result;
}
export function applyCommands(before: Plan, cmds: Command[]) {
  if (!Array.isArray(cmds) || !cmds.length || cmds.length > 25)
    throw Error("Describe up to 25 changes.");
  let p = structuredClone(before);
  const kinds: string[] = [];
  for (const c of cmds) {
    const k = c.kind,
      at = String(c.position || "").toLowerCase();
    if ([c.x, c.y, c.w, c.h].some((n) => n != null && !Number.isFinite(n)))
      throw Error("Use numeric dimensions.");
    if (k === "Venue") {
      if (!c.w || !c.h || Math.min(c.w, c.h) < 6 || Math.max(c.w, c.h) > 160)
        throw Error("Use hall dimensions from 6 to 160 m.");
      p = resize(p, c.w, c.h);
      continue;
    }
    if (k === "Roofed" || k === "Roofless") {
      p.roof = k;
      continue;
    }
    if (
      c.quantity != null &&
      (!Number.isInteger(c.quantity) || c.quantity < 0 || c.quantity > 500)
    )
      throw Error("Enter 0–500 units of each type.");
    if (k === "HeaterStock") {
      if (c.quantity == null) throw Error("Enter the number of heaters.");
      p.heaterStock = c.quantity;
      continue;
    }
    if (chairs.includes(k)) {
      if (c.quantity != null)
        p.specs = {
          ...p.specs,
          [k]: { ...spec(p, k), quantity: c.quantity, limited: true },
        };
      kinds.push(k);
      continue;
    }
    if (!facilities.includes(k)) throw Error("Unsupported object " + k);
    if (["Stage", "Entrance"].includes(k))
      p.items = p.items.filter((o) => o.kind !== k || o.lock);
    const o = item(k, 0, 0, c.w, c.h);
    if (k === "Stage" && !c.w) o.w = Math.min(12, p.width * 0.5);
    if (k === "Wall" && /left|right/.test(at) && !c.w) [o.w, o.h] = [o.h, o.w];
    if (Math.min(o.w, o.h) < 0.15)
      throw Error("Objects must have positive dimensions.");
    o.x =
      c.x ??
      (/left|west/.test(at)
        ? o.w / 2
        : /right|east/.test(at)
          ? p.width - o.w / 2
          : p.width / 2);
    o.y =
      c.y ??
      (/top|north|front/.test(at)
        ? o.h / 2
        : /bottom|south|back|rear/.test(at) ||
            (k === "Entrance" && !/left|right/.test(at))
          ? p.height - o.h / 2
          : p.height / 2);
    const stage = p.items.find((t) => t.kind === "Stage");
    if (stage && /behind/.test(at) && k !== "Stage") {
      if (!c.w && k === "Wall") o.w = stage.w;
      o.x = stage.x;
      o.y = stage.y - (stage.h + o.h) / 2 - 0.1;
    }
    p.items.push(o);
  }
  if (
    p.roof === "Roofless" &&
    cmds.some((c) => ["Heating", "Sunlight"].includes(c.kind))
  )
    throw Error("Use a heater count outdoors, for example 8 heaters.");
  if (kinds.length) {
    p.kinds = [...new Set(kinds)];
    p.shape = p.kinds.length > 1 ? "Mixed" : p.kinds[0];
  }
  generate(p);
  const bad = errors(p);
  if (bad.length) throw Error(bad[0] + " No changes applied.");
  return p;
}
