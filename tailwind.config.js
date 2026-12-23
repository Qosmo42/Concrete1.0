/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#0d0d0f",
        surface: "#161619",
        "surface-hover": "#1e1e22",
        border: "#2a2a2f",
        cinnabar: "#dc4c2e",
        "cinnabar-dark": "#a33620",
        ink: "#e8e8ea",
        "ink-muted": "#9a9aa2",
      },
    },
  },
  plugins: [],
}
