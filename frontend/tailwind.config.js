/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: '#174C3C',
          50: '#EEF5F2',
          100: '#D4E6DF',
          200: '#A9CEBF',
          300: '#7EB5A0',
          400: '#4E8F76',
          500: '#276B54',
          600: '#1D5946',
          700: '#174C3C',
          800: '#113A2E',
          900: '#0B261E',
        },
        sage: {
          DEFAULT: '#A8C7AD',
          50: '#F4F8F4',
          100: '#E7F0E8',
          200: '#CFE1D2',
          300: '#A8C7AD',
          400: '#82AB88',
          500: '#608E67',
          600: '#496E4F',
        },
        cream: {
          DEFAULT: '#FAF9F4',
          50: '#FDFCF9',
          100: '#FAF9F4',
          200: '#F3F1E8',
          300: '#E8E4D6',
          400: '#D6D0BD',
        },
        peach: {
          DEFAULT: '#F2A66A',
          50: '#FEF5EE',
          100: '#FDE8D6',
          200: '#F9CFA9',
          300: '#F5B883',
          400: '#F2A66A',
          500: '#E58A42',
          600: '#C96D24',
        },
        charcoal: {
          DEFAULT: '#252B27',
          50: '#F2F3F2',
          100: '#E1E3E2',
          200: '#C2C7C4',
          300: '#9BA39E',
          400: '#6D7671',
          500: '#4D5550',
          600: '#39403C',
          700: '#252B27',
          800: '#191D1A',
          900: '#101311',
        },
      },
      fontFamily: {
        sans: ['"DM Sans"', 'Manrope', 'system-ui', 'sans-serif'],
        display: ['Manrope', '"DM Sans"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 4px 24px -4px rgba(23, 76, 60, 0.08), 0 2px 8px -2px rgba(37, 43, 39, 0.04)',
        elevated: '0 16px 40px -12px rgba(23, 76, 60, 0.14), 0 4px 12px -4px rgba(37, 43, 39, 0.06)',
        card: '0 1px 3px rgba(37, 43, 39, 0.04), 0 8px 24px -8px rgba(23, 76, 60, 0.08)',
        glow: '0 12px 32px -8px rgba(242, 166, 106, 0.4)',
      },
      borderRadius: {
        '2xl': '1.25rem',
        '3xl': '1.75rem',
        '4xl': '2.25rem',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        'float-slow': {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-in-right': {
          '0%': { opacity: '0', transform: 'translateX(24px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        float: 'float 5s ease-in-out infinite',
        'float-slow': 'float-slow 7s ease-in-out infinite',
        'fade-up': 'fade-up 0.6s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        'fade-in': 'fade-in 0.4s ease-out forwards',
        'slide-in-right': 'slide-in-right 0.35s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        shimmer: 'shimmer 1.8s infinite',
      },
    },
  },
  plugins: [],
};
