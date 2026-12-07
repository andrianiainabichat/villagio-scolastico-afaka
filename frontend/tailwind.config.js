const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg: v('bg'), surface: v('surface'), surface2: v('surface2'), line: v('line'),
        ink: v('ink'), muted: v('muted'), bar: v('bar'), barink: v('bar-ink'),
        accent: v('accent'), onaccent: v('accent-ink'),
        danger: v('danger'), warn: v('warn'), ok: v('ok'), info: v('info'),
      },
      fontFamily: {
        display: ['"Saira Semi Condensed"', '"Arial Narrow"', 'system-ui', 'sans-serif'],
        sans: ['system-ui', '"Segoe UI"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
