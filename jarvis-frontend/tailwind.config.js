/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        jarvis: {
          bg: '#060a14',
          surface: '#0d1424',
          card: '#111a2e',
          border: '#1e293b',
          accent: '#38bdf8',
          cyan: '#22d3ee',
        },
      },
    },
  },
  plugins: [],
};
