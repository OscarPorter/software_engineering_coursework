/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Test settings for Vitest. Components need a document, so tests run in jsdom.
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.js'],
  },
})
