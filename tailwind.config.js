/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-poppins)', 'Poppins', 'system-ui', 'sans-serif'],
      },
      colors: {
        primary: '#f3f4f6',
        secondary: '#ffffff',
        accent: '#8CFF2A',
        ink: '#1b1f1a',
        muted: '#5b6358',
        line: '#e2e6df',
      },
    },
  },
  plugins: [],
}
