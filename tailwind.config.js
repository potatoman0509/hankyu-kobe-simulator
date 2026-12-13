import dadsThemePlugin from '@digital-go-jp/tailwind-theme-plugin';
import containerQueries from '@tailwindcss/container-queries';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    screens: {
      sm: '40em',
      md: '48em',
      lg: '64em',
      xl: '80em',
      '2xl': '96em',
    },
    extend: {},
  },
  plugins: [dadsThemePlugin, containerQueries],
};
