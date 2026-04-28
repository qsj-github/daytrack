import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'DayTrack · 行迹录',
        short_name: 'DayTrack',
        description: '专注个人行为监控与时间管理的桌面应用',
        theme_color: '#0ea5e9'
      }
    })
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
  },
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
})
