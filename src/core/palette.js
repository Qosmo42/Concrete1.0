// Color themes. Each theme has two calm colors (background, primary), a softer secondary and one loud accent.
// Effects get them as frame.colors and frame.color(name, alpha). Add a theme here and it appears in the app.

export const THEMES = {
  ink: { name: "Ink", background: "#0b0b0c", primary: "#efe9df", secondary: "#6f7378", accent: "#d4ff3a" },
  signal: { name: "Signal", background: "#121417", primary: "#c9d4df", secondary: "#55606b", accent: "#ff3b2f" },
  orchid: { name: "Orchid", background: "#0e0a14", primary: "#f1e6ff", secondary: "#6a5b80", accent: "#ff4fd8" },
  tangerine: { name: "Tangerine", background: "#f4efe6", primary: "#141414", secondary: "#9a948a", accent: "#ff7a1a" },
  ocean: { name: "Ocean", background: "#04121c", primary: "#d6f3ff", secondary: "#2f6f8f", accent: "#2ee6c5" },
};

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Colors for the frame object: hex strings, 0..1 arrays for shaders and a helper for rgba() strings. */
export function themeColors(id) {
  const t = THEMES[id] || THEMES.ink;
  const names = ["background", "primary", "secondary", "accent"];
  const rgb = Object.fromEntries(names.map((k) => [k, hexToRgb(t[k])]));
  return {
    colors: Object.fromEntries(names.map((k) => [k, t[k]])),
    gl: Object.fromEntries(names.map((k) => [k, rgb[k].map((v) => v / 255)])),
    color(name, alpha = 1) {
      const c = rgb[name] || (/^#[0-9a-f]{6}$/i.test(name) ? hexToRgb(name) : rgb.primary);
      return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
    },
  };
}
