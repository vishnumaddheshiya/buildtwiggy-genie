/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
      },
      colors: {
        canvas: '#F7F5F0',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#141413',
          muted: '#5F5D57',
          subtle: '#8A867E',
        },
        brand: {
          DEFAULT: '#E85D04',
          hover: '#D05203',
          soft: '#FFF1E8',
          deep: '#9A3D02',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(20, 20, 19, 0.04), 0 6px 20px rgba(20, 20, 19, 0.04)',
        elevated: '0 10px 30px rgba(20, 20, 19, 0.08)',
      },
    },
  },
  plugins: [],
};
