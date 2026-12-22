const palette = {
    primary: '#2457D6',
    surface: '#F5F6F8',
    ink: '#20242B',
    muted: '#667085',
    border: '#DEE2E9',
};

/** @type {import('tailwindcss').Config} */
export default {
    content: [
        './resources/**/*.blade.php',
        './resources/**/*.js',
        './app/Livewire/**/*.php',
    ],
    theme: {
        extend: {
            colors: {
                ...palette,
                brand: {
                    terracotta: palette.primary,
                    teal: palette.primary,
                    cream: palette.surface,
                    ink: palette.ink,
                },
            },
            fontFamily: {
                heading: ['system-ui', 'sans-serif'],
                body: ['system-ui', 'sans-serif'],
            },
        },
    },
    plugins: [],
};
