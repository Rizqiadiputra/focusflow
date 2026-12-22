/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Instrument Sans"', 'system-ui', 'sans-serif'],
        display: ['"Sofia Sans Condensed"', '"Instrument Sans"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: { DEFAULT: '#16181d', soft: '#5b6170', faint: '#9aa0ad' },
        line: { DEFAULT: '#e7e8ec', dark: '#2a2d35' },
        surface: { DEFAULT: '#ffffff', dark: '#17191f' },
        canvas: { DEFAULT: '#f6f6f8', dark: '#0f1014' },
        brand: { DEFAULT: '#ba4949', soft: '#f6e4e4' },
      },
      boxShadow: { card: '0 1px 2px rgba(16,18,24,.05), 0 4px 16px rgba(16,18,24,.04)' },
    },
  },
  plugins: [],
};
