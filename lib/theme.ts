import type { Answers } from "./questions";

/**
 * THE THEME ENGINE. One site, dressed differently.
 * Age sets the mood, look adjusts it, and everything ends up as CSS variables on <html>.
 *
 * TO USE YOUR OWN PALETTE: change the hex codes in `brand`. Nothing else needs to move.
 */
export const brand = {
  cherry: "#B8123A",   // primary
  fig: "#3B0F1E",      // text and dark areas
  guava: "#F0839A",    // secondary
  butter: "#F5DF88",   // accent
  pistachio: "#C4D29A",// accent
  moss: "#56642B",     // quiet accent
  milk: "#FBEAEA",     // background
  paper: "#FFF9F7",    // raised surfaces
} as const;

export type ThemeAge = Answers["age"];
export type Look = NonNullable<Answers["look"]>;

export interface Theme {
  ageGroup: ThemeAge;
  presentationPreference: Look;
  colorTokens: { bg: string; surface: string; ink: string; muted: string; accent: string; onAccent: string; blush: string; leaf: string; pop: string; line: string };
  typographyScale: { base: number; ratio: number; display: string; displaySpacing: string };
  animationIntensity: "lively" | "soft" | "subtle" | "still";
  illustrationStyle: "characters" | "scrapbook" | "editorial" | "quiet";
  layoutDensity: { radius: string; gap: string };
  accessibilitySettings: { minTarget: string };
}

const serif = "var(--font-rozha), 'Times New Roman', serif";
const sans = "var(--font-anek), system-ui, sans-serif";
const round = "var(--font-baloo), var(--font-anek), sans-serif";

type AgeTheme = Pick<Theme, "animationIntensity" | "illustrationStyle"> & {
  bg: string; surface: string; blush: string; accent?: string; base: number; ratio: number; display: string; radius: number; gap: number; target: number;
};
const kids: AgeTheme = { bg: "#FBE9A0", surface: "#FFFBEC", blush: "#F9B4C1", base: 20, ratio: 0.82, display: round, radius: 28, gap: 1.1, target: 64, animationIntensity: "lively", illustrationStyle: "characters" };
const teens: AgeTheme = { bg: "#F9D3DA", surface: "#FFF8F6", blush: brand.butter, base: 17, ratio: 0.96, display: serif, radius: 6, gap: 1, target: 52, animationIntensity: "lively", illustrationStyle: "scrapbook" };
const ageThemes: Record<ThemeAge, AgeTheme> = {
  a5: kids, a12: teens, a16: teens,
  a20: { bg: brand.milk, surface: brand.paper, blush: "#F7BFC9", base: 17, ratio: 1, display: serif, radius: 14, gap: 1, target: 50, animationIntensity: "soft", illustrationStyle: "editorial" },
  a31: { bg: "#F0F1E4", surface: "#FBFBF5", blush: "#F2D2D6", base: 17, ratio: 0.86, display: serif, radius: 4, gap: 1.15, target: 50, animationIntensity: "subtle", illustrationStyle: "quiet" },
  a51: { bg: "#FFFAF5", surface: "#FFFFFF", blush: "#F9E3E5", accent: "#8E0C2C", base: 21, ratio: 0.74, display: serif, radius: 8, gap: 1.25, target: 60, animationIntensity: "still", illustrationStyle: "quiet" },
};

function mix(a: string, b: string, t: number) {
  const n = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [n(a), n(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

export function buildTheme(age: ThemeAge = "a20", look: Look = "neutral"): Theme {
  const t = ageThemes[age];
  const structured = look === "structured", soft = look === "soft";
  const bg = soft ? mix(t.bg, "#FCDDE2", 0.5) : structured ? mix(t.bg, "#DADECB", 0.75) : t.bg;
  const accent = structured ? brand.fig : t.accent ?? brand.cherry;
  return {
    ageGroup: age, presentationPreference: look,
    colorTokens: {
      bg, surface: structured ? mix(t.surface, "#F3F4EA", 0.7) : t.surface, ink: brand.fig, muted: mix(brand.fig, bg, 0.22),
      accent, onAccent: "#FFFFFF", pop: t.accent ?? brand.cherry,
      blush: structured ? "#BFC6A4" : soft ? mix(t.blush, brand.guava, 0.3) : t.blush,
      leaf: brand.pistachio, line: mix(bg, brand.fig, 0.22),
    },
    typographyScale: { base: t.base, ratio: structured ? t.ratio * 0.9 : t.ratio, display: structured ? sans : t.display, displaySpacing: structured ? "-0.035em" : "-0.015em" },
    animationIntensity: structured && t.animationIntensity !== "still" ? "subtle" : t.animationIntensity,
    illustrationStyle: t.illustrationStyle,
    layoutDensity: { radius: `${structured ? 2 : soft ? t.radius + 10 : t.radius}px`, gap: `${t.gap}` },
    accessibilitySettings: { minTarget: `${t.target}px` },
  };
}

export function themeVars(t: Theme): Record<string, string> {
  const c = t.colorTokens;
  return {
    "--bg": c.bg, "--surface": c.surface, "--ink": c.ink, "--muted": c.muted, "--accent": c.accent, "--on-accent": c.onAccent,
    "--blush": c.blush, "--leaf": c.leaf, "--pop": c.pop, "--line": c.line,
    "--base": `${t.typographyScale.base / 16}rem`, "--ratio": String(t.typographyScale.ratio),
    "--display": t.typographyScale.display, "--display-spacing": t.typographyScale.displaySpacing,
    "--display-weight": t.typographyScale.display === serif ? "400" : "700",
    "--radius": t.layoutDensity.radius, "--gap": t.layoutDensity.gap, "--target": t.accessibilitySettings.minTarget,
  };
}

export const ageLabels: { id: ThemeAge; label: string; mood: string }[] = [
  { id: "a5", label: "5 to 11", mood: "Playful" }, { id: "a16", label: "12 to 19", mood: "Scrapbook" },
  { id: "a20", label: "20 to 30", mood: "Editorial" }, { id: "a31", label: "31 to 50", mood: "Calm" }, { id: "a51", label: "Over 50", mood: "Clear" },
];
export const lookLabels: { id: Look; label: string }[] = [
  { id: "neutral", label: "Signature" }, { id: "soft", label: "Feminine" }, { id: "structured", label: "Masculine" },
];
