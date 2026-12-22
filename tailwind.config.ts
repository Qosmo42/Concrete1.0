import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        swiggy: {
          orange: "#FC8019",
          orangeDark: "#E46A07",
          orangeLight: "#FFF3E8",
          charcoal: "#171A29",
          slate: "#282C3F",
          muted: "#686B78",
          cream: "#FFFDF9",
          sand: "#F7F4EE",
          emerald: "#1BA672",
          emeraldLight: "#E8F8F1",
          border: "#E9E9EB",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "sans-serif"],
        display: ["var(--font-jakarta)", "Plus Jakarta Sans", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "monospace"],
      },
      boxShadow: {
        phone:
          "0 28px 70px -15px rgba(23, 26, 41, 0.28), 0 0 0 10px #171A29, 0 0 0 12px #363B54",
        card: "0 4px 20px -2px rgba(23, 26, 41, 0.06)",
        float: "0 14px 34px -6px rgba(252, 128, 25, 0.36)",
      },
    },
  },
  plugins: [],
};

export default config;
