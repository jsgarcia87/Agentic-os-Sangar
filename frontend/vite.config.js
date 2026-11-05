import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Puerto propio (el 5173 lo usan los demás proyectos Vite, p. ej. Taskoria).
    // strictPort: si está ocupado, falla en vez de irse a otro puerto que el lanzador no conoce.
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
});
