/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Tokens del editor — mismos nombres que en el mockup de referencia
        // (workflow-editor-mockup.html) para mantener consistencia visual.
        canvas: '#14161C',
        panel: '#1B1E27',
        panel2: '#20242F',
        line: '#2A2D38',
        dot: '#262A35',
        ink: '#EDEEF2',
        'ink-dim': '#8A8F9C',
        'ink-faint': '#565B69',
        trigger: '#4FD1AE',
        logic: '#E8B355',
        action: '#6C9BFF',
        data: '#D1957D',
        danger: '#E8656B',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
};
