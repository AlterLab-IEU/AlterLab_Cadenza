import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Cadenza dev server: localhost only (Web MIDI needs a secure context, and localhost counts as one).
export default defineConfig({
  plugins: [react()],
  server: { host: 'localhost', port: 5230, strictPort: true },
  preview: { host: 'localhost' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1400,
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ }] } },
    },
  },
});
