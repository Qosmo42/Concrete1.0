/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '"Noto Sans Tamil"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        tamil: ['"Noto Sans Tamil"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa',
          500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95', 950: '#2e1065',
        },
      },
      boxShadow: { card: '0 1px 2px rgba(17,12,46,.06), 0 8px 24px -12px rgba(17,12,46,.18)' },
    },
  },
  plugins: [],
}
