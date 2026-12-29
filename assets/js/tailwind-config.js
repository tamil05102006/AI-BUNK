/** @type {import('tailwindcss').Config} */
globalThis.tailwind = globalThis.tailwind || {};
globalThis.tailwind.config = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        /* Explicit Luxury Velvet Wine & Rose Gold Palette */
        'velvet-wine': '#1C0B14',
        'velvet-plum': '#2B1320',
        'rose-gold': '#E0A98F',
        'soft-copper': '#C87D55',
        'warm-pearl': '#FBF5F1',
        'blush-pearl': '#F5EBE6',
        'warm-cream': '#FDFBF7',

        /* Remapped Semantic Surface & Ink Tokens (Warm Cream cards + Velvet Wine ink) */
        'navy-deep': '#FBF5F1',
        'navy-base': '#F5EBE6',
        'navy-surface': '#FDFBF7',
        'navy-elevated': '#F1E2DA',
        'navy-border': '#DFC7BA',
        'ink-primary': '#1C0B14',
        'ink-secondary': '#573B46',
        'ink-muted': '#7D606B',

        /* Accent Tokens Mapped to Rose Gold / Soft Copper / Warm Pearl / Deep Emerald */
        'electric-blue': '#B06A46',
        'on-electric-blue': '#FDFBF7',
        'neon-green': '#1E6B47',
        'on-neon-green': '#FDFBF7',
        'energy-orange': '#C87D55',
        'on-energy-orange': '#FDFBF7',
        'solar-yellow': '#E0A98F',
        'on-solar-yellow': '#1C0B14',

        /* Semantic States */
        'success': '#1E6B47',
        'on-success': '#FDFBF7',
        'success-container': 'rgba(30, 107, 71, 0.12)',
        'on-success-container': '#134A30',
        'error': '#B3261E',
        'on-error': '#FDFBF7',
        'error-container': 'rgba(179, 38, 30, 0.12)',
        'on-error-container': '#8C1D18',
        'warning': '#9C5A34',
        'on-warning': '#FDFBF7',
        'warning-container': 'rgba(224, 169, 143, 0.28)',
        'on-warning-container': '#5A2E16',
        'info-container': 'rgba(200, 125, 85, 0.16)',
        'on-info-container': '#6F3B20',
      },
      borderRadius: {
        'sm': '6px',
        'DEFAULT': '10px',
        'md': '12px',
        'lg': '16px',
        'xl': '24px',
        'full': '9999px',
      },
      fontFamily: {
        'display': ['"Afacad Flux"', 'sans-serif'],
        'headline': ['"Afacad Flux"', 'sans-serif'],
        'title': ['"Instrument Sans"', 'sans-serif'],
        'body': ['"Instrument Sans"', 'sans-serif'],
        'label': ['"Instrument Sans"', 'sans-serif'],
        'mono': ['"Spline Sans Mono"', 'monospace'],
      },
      fontSize: {
        'display-lg': ['48px', { lineHeight: '54px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'display-lg-mobile': ['32px', { lineHeight: '38px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-lg': ['32px', { lineHeight: '38px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-md': ['24px', { lineHeight: '30px', letterSpacing: '-0.15px', fontWeight: '600' }],
        'title-lg': ['20px', { lineHeight: '28px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '24px', fontWeight: '600' }],
        'body-lg': ['16px', { lineHeight: '24px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '20px', fontWeight: '400' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0.1px', fontWeight: '600' }],
        'label-sm': ['12px', { lineHeight: '16px', letterSpacing: '0.35px', fontWeight: '600' }],
        'mono-lg': ['24px', { lineHeight: '32px', letterSpacing: '-0.2px', fontWeight: '700' }],
        'mono-md': ['14px', { lineHeight: '20px', fontWeight: '500' }],
      },
    },
  },
};
if (typeof module !== 'undefined') module.exports = globalThis.tailwind.config;
