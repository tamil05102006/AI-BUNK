/** @type {import('tailwindcss').Config} */
globalThis.tailwind = globalThis.tailwind || {};
globalThis.tailwind.config = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        /* Primary Luxury Palette: Forest Green / Cream / Coral */
        'forest-deep': '#0B1612',
        'forest-base': '#13221C',
        'forest-green': '#2D493B',
        'forest-glow': '#3A5E4C',
        'cream': '#F3EADB',
        'cream-muted': '#C7BEB0',
        'coral': '#FF7F50',
        'coral-soft': '#FFB08F',

        /* Backwards-compatible brand aliases */
        'velvet-wine': '#0F1C17',
        'velvet-plum': '#1B2E26',
        'rose-gold': '#FF9E78',
        'soft-copper': '#FF7F50',
        'warm-pearl': '#F3EADB',
        'blush-pearl': '#DDD2C2',
        'warm-cream': '#F3EADB',

        /* Semantic Dark Luxury Surfaces & High-Contrast Cream Ink */
        'navy-deep': 'rgba(13, 25, 20, 0.58)',
        'navy-base': '#111F19',
        'navy-surface': 'rgba(22, 38, 31, 0.48)',
        'navy-elevated': 'rgba(45, 73, 59, 0.42)',
        'navy-border': 'rgba(243, 234, 219, 0.16)',
        'ink-primary': '#F3EADB',
        'ink-secondary': '#C7BEB0',
        'ink-muted': '#9BA39A',

        /* Accent Tokens Mapped to Coral / Cream / Luminous Emerald */
        'electric-blue': '#FF9E78',
        'on-electric-blue': '#0E1914',
        'neon-green': '#6EE7B7',
        'on-neon-green': '#0B1612',
        'energy-orange': '#FF7F50',
        'on-energy-orange': '#0E1914',
        'solar-yellow': '#F3EADB',
        'on-solar-yellow': '#0E1914',

        /* Semantic States */
        'success': '#6EE7B7',
        'on-success': '#0B1612',
        'success-container': 'rgba(110, 231, 183, 0.14)',
        'on-success-container': '#A7F3D0',
        'error': '#FF8A80',
        'on-error': '#1A0A0A',
        'error-container': 'rgba(255, 138, 128, 0.14)',
        'on-error-container': '#FFD0CC',
        'warning': '#FFB08F',
        'on-warning': '#1A0F0A',
        'warning-container': 'rgba(255, 127, 80, 0.16)',
        'on-warning-container': '#FFD6C4',
        'info-container': 'rgba(45, 73, 59, 0.45)',
        'on-info-container': '#F3EADB',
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
        'display-lg': ['54px', { lineHeight: '58px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'display-lg-mobile': ['34px', { lineHeight: '40px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-lg': ['34px', { lineHeight: '40px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-md': ['24px', { lineHeight: '30px', letterSpacing: '-0.15px', fontWeight: '600' }],
        'title-lg': ['20px', { lineHeight: '28px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '24px', fontWeight: '600' }],
        'body-lg': ['16px', { lineHeight: '25px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '20px', fontWeight: '400' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0.15px', fontWeight: '600' }],
        'label-sm': ['12px', { lineHeight: '16px', letterSpacing: '0.35px', fontWeight: '600' }],
        'mono-lg': ['24px', { lineHeight: '32px', letterSpacing: '-0.2px', fontWeight: '700' }],
        'mono-md': ['14px', { lineHeight: '20px', fontWeight: '500' }],
      },
    },
  },
};
if (typeof module !== 'undefined') module.exports = globalThis.tailwind.config;
