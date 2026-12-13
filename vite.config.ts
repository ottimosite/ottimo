import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Sibling packages (@ottimo/admin-console, components) are symlinked
  // with their own node_modules; without dedupe their hooks bind to a
  // second React copy and throw invalid-hook errors at runtime.
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/.netlify/functions': {
        target: 'http://127.0.0.1:9999',
        changeOrigin: true,
      },
    },
  },
})
