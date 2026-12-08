import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { linesPlugin } from './vite-lines';

export default defineConfig(({ mode }) => ({
  base: '/Cross-line/',
  plugins: [react(), linesPlugin()],
  // The generated client reads this Node-style constant in the browser.
  define: { 'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development') },
}));
