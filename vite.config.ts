import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// https://vite.dev/config/
// AWS S3 uses root path, GitHub Pages uses /Hive/
const isGitHubPages = process.env.DEPLOY_TARGET === 'github'
const base = isGitHubPages ? '/Hive/' : '/'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
