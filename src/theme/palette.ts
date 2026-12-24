import { accentColor, type Settings } from "../settings";

type RGB = [number, number, number];
type Edit = {
  style: CSSStyleDeclaration;
  key: string;
  before: string;
  after: string;
  priority: string;
};
type State = {
  signature: string;
  generation: number;
  sheets: WeakSet<CSSStyleSheet>;
  /** Inline sheets without a native signature, with the rules last inspected. */
  rejected: WeakMap<CSSStyleSheet, { rules: CSSRule[]; checkedAt: number }>;
  edits: Map<CSSStyleSheet, Edit[]>;
  releasedSheets: number;
  attached: CSSStyleSheet[];
  complete: boolean;
  editCount: number;
  writes: number;
  processedSheets: number;
  restoredWrites: number;
};
const REJECTED_RECHECK_MS = 60_000;
const COLOR = /#[a-f\d]{8}\b|#[a-f\d]{6}\b|#[a-f\d]{4}\b|#[a-f\d]{3}\b|rgba?\([^)]*\)/gi;
const PROPERTY =
  /^(?:--[\w-]+|background(?:-color|-image)?|color|(?:border(?:-\w+)?|outline)(?:-color)?|box-shadow|text-shadow|fill|stroke|caret-color)$/;

function parse(value: string): [RGB, number] | undefined {
  if (value.startsWith("#")) {
    let hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map((x) => x + x).join("");
    if (hex.length !== 6 && hex.length !== 8) return;
    return [
      [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB,
      hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1,
    ];
  }
  const parts = value
    .slice(value.indexOf("(") + 1, -1)
    .trim()
    .split(/[\s,/]+/);
  if (parts.length !== 3 && parts.length !== 4) return;
  const channel = (x: string) => parseFloat(x) * (x.endsWith("%") ? 2.55 : 1);
  const rgb = parts.slice(0, 3).map(channel) as RGB;
  const alpha =
    parts[3] === undefined ? 1 : parseFloat(parts[3]) / (parts[3].endsWith("%") ? 100 : 1);
  if (![...rgb, alpha].every(Number.isFinite)) return;
  return [rgb, alpha];
}

function mix(a: RGB, b: RGB, ratio: number): RGB {
  return a.map((v, i) => Math.round(v + (b[i] - v) * ratio)) as RGB;
}

/** Retint cool native colors; preserve warning, success, error, neutral text and alpha. */
export function retintColor(value: string, settings: Settings, background = false): string {
  const parsed = parse(value);
  if (!parsed) return value;
  const [rgb, alpha] = parsed;
  if (alpha === 0) return value;
  const [r, g, b] = rgb;
  const max = Math.max(...rgb),
    min = Math.min(...rgb);
  const span = max - min;
  // Muted menu fills include neutral charcoal and nearly gray blue tones.
  // Never apply this extra pass to text, shadows, icons or black scrims.
  if (
    background &&
    min >= 13 &&
    max <= 105 &&
    span <= 24 &&
    b >= r &&
    b >= g &&
    settings.tint > 0
  ) {
    const tone = parse(accentColor(settings))![0];
    const shifted = mix(rgb, tone, (0.32 * settings.tint) / 100);
    return alpha === 1
      ? `rgb(${shifted.join(", ")})`
      : `rgba(${shifted.join(", ")}, ${Number(alpha.toFixed(3))})`;
  }
  // Blue/cool-gray Steam chrome only. Leave status greens/reds and purples alone.
  if (b < g || g < r || b - r < 7 || (max > 242 && span < 24)) return value;
  const accent = parse(accentColor(settings))?.[0] ?? [161, 139, 255];
  const tint = settings.tint / 100;
  const light = (max + min) / 2;
  let next: RGB;
  if (span > 55 && light > 65) {
    const brightness = Math.max(0.42, Math.min(1, max / 255));
    next = mix(rgb, accent.map((v) => Math.round(v * brightness)) as RGB, 0.75 + 0.2 * tint);
  } else {
    const gray: RGB = [light, light, light];
    const violet = mix(gray, accent, 0.24 * tint);
    next = mix(rgb, violet, 0.7);
  }
  return alpha === 1
    ? `rgb(${next.join(", ")})`
    : `rgba(${next.join(", ")}, ${Number(alpha.toFixed(3))})`;
}

/**
 * Change only Steam-owned CSS rules. Keep their specificity, animations,
 * cascade and original values. No downloaded skins or shader overlays.
 */
export class NativePalette {
  private states = new Map<Document, State>();
  private colorSignature = "";
  private generation = 0;
  private backgroundColors = new Map<string, string>();
  private otherColors = new Map<string, string>();

  constructor(private readonly now: () => number = Date.now) {}

  private recolor(value: string, background: boolean, settings: Settings): string {
    const cache = background ? this.backgroundColors : this.otherColors;
    const previous = cache.get(value);
    if (previous !== undefined) return previous;
    const result = retintColor(value, settings, background);
    // Share pure conversions across native documents, but cap both caches.
    // No retained CSS objects, unbounded history, or stale accent values.
    if (cache.size < 1024 && value.length <= 128) cache.set(value, result);
    return result;
  }

  sync(doc: Document, settings: Settings, own: HTMLStyleElement): number {
    const signature = accentColor(settings) + ":" + settings.tint;
    let state = this.states.get(doc);
    let restoredWrites = 0;
    if (state && state.signature !== signature) {
      restoredWrites = this.restore(doc);
      state = undefined;
    }
    if (!state) {
      state = {
        signature,
        generation: ++this.generation,
        sheets: new WeakSet(),
        rejected: new WeakMap(),
        edits: new Map(),
        releasedSheets: 0,
        attached: [],
        complete: false,
        editCount: 0,
        writes: 0,
        processedSheets: 0,
        restoredWrites,
      };
      this.states.set(doc, state);
    }
    // CSSStyleDeclaration objects retain their parent CSS rules/sheets.
    // Restore and forget sheets that are no longer attached to this document,
    // rather than retaining them for the entire Gaming Mode session.
    const sheets = Array.from(doc.styleSheets);
    const ownSheet = own.sheet;
    const sameSheets =
      sheets.length === state.attached.length &&
      sheets.every((sheet, i) => sheet === state.attached[i]);
    if (sameSheets && state.complete) return state.editCount;
    if (!sameSheets) {
      const attached = new Set(sheets);
      for (const sheet of state.attached) {
        if (attached.has(sheet)) continue;
        const edits = state.edits.get(sheet);
        if (edits) {
          state.restoredWrites += this.restoreEdits(edits);
          state.edits.delete(sheet);
          state.editCount -= edits.length;
          state.releasedSheets++;
        }
        state.sheets.delete(sheet);
        state.rejected.delete(sheet);
      }
      state.attached = sheets;
    }
    // Retry every unknown sheet, even if the list is stable. A stylesheet
    // might have been unreadable or not yet contained a native signature.
    // The fast path requires exact identity, never only stylesheet count.
    state.complete = false;
    if (this.colorSignature !== signature) {
      this.colorSignature = signature;
      this.backgroundColors.clear();
      this.otherColors.clear();
    }
    const recolor = (value: string, background: boolean): string =>
      this.recolor(value, background, settings);
    const now = this.now();
    for (const sheet of sheets) {
      if (state.sheets.has(sheet) || sheet.ownerNode === own || sheet === ownSheet) continue;
      const owner = sheet.ownerNode as HTMLElement | undefined;
      if (owner?.id && /(?:decky|plugin|theme|frosted)/i.test(owner.id)) continue;
      // Valve's external styles in Gaming Mode are served under /css/.
      // Inline cloned sheets are accepted only with clear native signatures.
      const href = sheet.href;
      if (href) {
        try {
          const url = new URL(href, doc.baseURI);
          if (
            !url.pathname.startsWith("/css/") ||
            (url.origin !== new URL(doc.baseURI).origin && url.hostname !== "steamloopback.host")
          )
            continue;
        } catch {
          continue;
        }
      }
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!href) {
        // Serializing cssText is costly. Comparing rule identity is not, so
        // inspect an unrecognized sheet again only after its rules change.
        const previous = state.rejected.get(sheet);
        if (
          previous &&
          now - previous.checkedAt < REJECTED_RECHECK_MS &&
          previous.rules.length === rules.length &&
          previous.rules.every((rule, i) => rule === rules[i])
        )
          continue;
        // A rule may be edited in place (including inside a grouping rule).
        // Revalidate even identical rule objects periodically.
        const current = Array.from(rules);
        const native = current.some((rule) =>
          /(?:\.[A-Za-z0-9_-]{10,}-(?:[:\s.{#\[]|$)|\.gpfocus|\.GamepadMode)/.test(
            rule.cssText.slice(0, 240),
          ),
        );
        if (!native) {
          state.rejected.set(sheet, { rules: current, checkedAt: now });
          continue;
        }
        state.rejected.delete(sheet);
      }
      state.sheets.add(sheet);
      state.processedSheets++;
      const edits: Edit[] = [];
      // Register before walking so partial edits remain reversible even if a
      // native sheet becomes unavailable during the walk.
      state.edits.set(sheet, edits);
      try {
        this.walk(rules, recolor, edits);
      } finally {
        if (!edits.length) state.edits.delete(sheet);
        state.editCount += edits.length;
        state.writes += edits.length;
      }
    }
    state.complete = sheets.every(
      (sheet) => state.sheets.has(sheet) || sheet === ownSheet || sheet.ownerNode === own,
    );
    return state.editCount;
  }

  report(doc: Document) {
    const state = this.states.get(doc);

    return {
      editedSheets: state?.edits.size ?? 0,
      edits: state?.editCount ?? 0,
      releasedSheets: state?.releasedSheets ?? 0,
    };
  }

  activity(doc: Document) {
    const state = this.states.get(doc);
    return {
      generation: state?.generation ?? 0,
      writes: state?.writes ?? 0,
      processedSheets: state?.processedSheets ?? 0,
      restoredWrites: state?.restoredWrites ?? 0,
    };
  }

  private walk(
    rules: CSSRuleList,
    recolor: (value: string, background: boolean) => string,
    edits: Edit[],
  ): void {
    for (const item of Array.from(rules)) {
      const rule = item as CSSRule & {
        style?: CSSStyleDeclaration;
        cssRules?: CSSRuleList;
        selectorText?: string;
      };
      if (
        rule.selectorText &&
        /(?:\.ff-|#frosted-fluorite|data-frosted-fluorite)/.test(rule.selectorText)
      )
        continue;
      if (rule.style) {
        for (const key of Array.from(rule.style)) {
          if (!PROPERTY.test(key)) continue;
          const before = rule.style.getPropertyValue(key);
          // Do not rewrite color-looking fragments in URLs or image assets.
          if (/url\(/i.test(before)) continue;
          const after = before.replace(COLOR, (value) =>
            recolor(value, key.startsWith("background")),
          );
          if (after === before) continue;
          const priority = rule.style.getPropertyPriority(key);
          try {
            rule.style.setProperty(key, after, priority);
            edits.push({
              style: rule.style,
              key,
              before,
              after: rule.style.getPropertyValue(key),
              priority,
            });
          } catch {
            /* Read-only CSS declaration. */
          }
        }
      }
      if (rule.cssRules) this.walk(rule.cssRules, recolor, edits);
    }
  }

  private restoreEdits(edits: Edit[]): number {
    let writes = 0;
    for (const edit of edits) {
      try {
        // Never overwrite a concurrent change another plugin made after ours.
        if (edit.style.getPropertyValue(edit.key) === edit.after) {
          edit.style.setProperty(edit.key, edit.before, edit.priority);
          writes++;
        }
      } catch {
        /* The stylesheet may have been destroyed. */
      }
    }
    return writes;
  }

  restore(doc: Document): number {
    const state = this.states.get(doc);
    if (!state) return 0;
    let writes = 0;
    for (const edits of state.edits.values()) writes += this.restoreEdits(edits);
    this.states.delete(doc);
    return writes;
  }
}
