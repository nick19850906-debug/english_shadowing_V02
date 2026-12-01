/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Noto Sans KR"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        cream: '#FFFBF5',
        oat: '#F7EFE5',
        peach: '#FFE8D6',
        espresso: '#1F1714',
        cocoa: '#4A3831',
        coral: '#F97316',
      },
      boxShadow: {
        warm: '0 10px 30px -10px rgba(180, 95, 50, 0.15)',
        'warm-lg': '0 18px 42px -14px rgba(180, 95, 50, 0.22)',
      },
    },
  },
  plugins: [],
};
