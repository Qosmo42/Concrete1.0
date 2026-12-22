/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#F7F5F0",
        "paper-warm": "#EFECE4",
        ink: "#14191D",
        "ink-muted": "#4C565C",
        "ink-soft": "#6D767B",
        rule: "#D7D1C5",
        "rule-strong": "#B9B1A1",
        signal: "#C83E2B",
        "signal-soft": "#F7E6E3",
        safe: "#1D6B63",
        "safe-soft": "#E4F0EE",
      },
      fontFamily: {
        serif: ['"Fraunces"', "Georgia", '"Times New Roman"', "serif"],
        sans: ['"IBM Plex Sans"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
