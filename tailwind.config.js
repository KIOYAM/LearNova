/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#0B0B14', 700: '#24242F', 600: '#3D3D4C', 500: '#5C5C70', 400: '#8B8B9E', 300: '#BDBDCA' },
        paper: { DEFAULT: '#FBF8F2', card: '#FFFFFF', sunk: '#F3EFE7' },
        brand: { DEFAULT: '#0B57FF', soft: '#E8EFFF', dark: '#0040CC', light: '#5B8BFF', glow: '#7AA2FF' },
        accent: { DEFAULT: '#FF7A1A', soft: '#FFF0E2' },
        good: { DEFAULT: '#0F9D58', soft: '#E3F6EC' },
        bad: { DEFAULT: '#E5484D', soft: '#FDEBEC' },
        grape: { DEFAULT: '#7A3FF2', soft: '#F1EAFF' },
        sun: { DEFAULT: '#FFD43B', soft: '#FFF6D4' },
        sky: { DEFAULT: '#CFE2FF', soft: '#EAF2FF' },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', '"Inter Tight"', '"Segoe UI Variable Display"', 'Segoe UI', 'system-ui', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'Inter', '"Segoe UI Variable Text"', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Cascadia Code"', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(11,11,20,0.04), 0 18px 40px -30px rgba(11,11,20,0.5)',
        lift: '0 2px 6px rgba(11,11,20,0.05), 0 26px 60px -34px rgba(11,11,20,0.55)',
        glass: '0 8px 30px -12px rgba(11,11,20,0.25)',
        blue: '0 14px 34px -16px rgba(11,87,255,0.8)',
      },
      borderRadius: { xl2: '1.4rem', xl3: '1.9rem', xl4: '2.6rem' },
      keyframes: {
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(14px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        fadeIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        sheetUp: { '0%': { transform: 'translateY(24px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
        shimmer: { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
      },
      animation: {
        'fade-up': 'fadeUp .45s cubic-bezier(.22,1,.36,1) both',
        'fade-in': 'fadeIn .3s ease both',
        float: 'float 6s ease-in-out infinite',
        'sheet-up': 'sheetUp .38s cubic-bezier(.22,1,.36,1) both',
        shimmer: 'shimmer 2.4s linear infinite',
      },
    },
  },
  plugins: [],
};
