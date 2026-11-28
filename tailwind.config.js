/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#211f45', 700: '#2f2c5e', 500: '#5a5691', 400: '#7a76a8' },
        paper: { DEFAULT: '#f7f5f0', card: '#ffffff', sunk: '#eeebe3' },
        brand: { DEFAULT: '#3b3a8f', soft: '#ecebff', dark: '#2a2970' },
        accent: { DEFAULT: '#c2703d', soft: '#fbeade' },
        good: { DEFAULT: '#1f7a53', soft: '#e2f3ea' },
        bad: { DEFAULT: '#b23b3b', soft: '#fbe7e7' },
      },
      fontFamily: {
        display: ['"Iowan Old Style"', 'Palatino', '"Palatino Linotype"', 'Georgia', 'serif'],
        sans: ['"Segoe UI"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Cascadia Code"', 'Consolas', 'monospace'],
      },
      boxShadow: { card: '0 1px 2px rgba(33,31,69,0.06), 0 12px 30px -18px rgba(33,31,69,0.45)' },
      borderRadius: { xl2: '1.25rem' },
    },
  },
  plugins: [],
};
