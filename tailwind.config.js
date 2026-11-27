/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      // "Ember": warm orange accent on ash greys.
      colors: {
        ember: {
          50: '#fff6ed', 100: '#ffead4', 200: '#ffd1a8', 300: '#ffb070', 400: '#ff8a3d',
          500: '#f26b16', 600: '#d9520c', 700: '#b33e0d', 800: '#8f3212', 900: '#742b12', 950: '#3f1306'
        }
      }
    }
  },
  plugins: []
};
