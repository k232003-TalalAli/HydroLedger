/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        border: 'var(--border)',
        text: 'var(--text)',
        'text-2': 'var(--text-2)',
        accent: 'var(--accent)',
        'accent-ink': 'var(--accent-ink)',
        alert: 'var(--alert)',
        'alert-ink': 'var(--alert-ink)',
      },
      fontFamily: {
        sans: ['"Instrument Sans"', 'system-ui', 'sans-serif'],
        mono: ['"DM Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        xs: ['13px', { lineHeight: '1.35' }],
        sm: ['15px', { lineHeight: '1.4' }],
        base: ['17px', { lineHeight: '1.5' }],
      },
      borderRadius: {
        card: '4px',
        btn: '2px',
      },
      letterSpacing: {
        label: '0.12em',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'pulse-critical': {
          '0%, 100%': { boxShadow: '0 0 0 0 color-mix(in srgb, var(--alert) 55%, transparent)' },
          '50%': { boxShadow: '0 0 0 4px color-mix(in srgb, var(--alert) 0%, transparent)' },
        },
        'value-flash': {
          '0%': { color: 'var(--accent)' },
          '100%': { color: 'var(--text)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.6s ease-in-out infinite',
        'pulse-critical': 'pulse-critical 1.4s ease-in-out infinite',
        'value-flash': 'value-flash 150ms ease-out',
      },
    },
  },
  plugins: [],
};
