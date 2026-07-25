import { defineConfig, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'
import { createReadStream, statSync } from 'node:fs'
import { join } from 'node:path'

// Vite plugin to stream large PDF files directly via Node.js fs.createReadStream.
// Sandbox environments kill standalone Python servers; integrating PDF serving
// into the Vite dev server keeps everything in one Node.js process and avoids
// CryptnetUrlCache restrictions that crash the server on large file reads.
function pdfServerPlugin(): Plugin {
  const PDF_DIR = fileURLToPath(new URL('./public/data/textbooks', import.meta.url));
  const PDF_ROUTE_PREFIX = '/data/textbooks/';
  return {
    name: 'daytrack-pdf-server',
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        const url = req.url || '';
        if (!url.startsWith(PDF_ROUTE_PREFIX) || !url.toLowerCase().endsWith('.pdf')) {
          return next();
        }
        try {
          const filename = decodeURIComponent(url.slice(PDF_ROUTE_PREFIX.length));
          const filePath = join(PDF_DIR, filename);
          const stat = statSync(filePath);
          const fileSize = stat.size;
          const range = req.headers.range;

          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
          res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
          res.setHeader('Accept-Ranges', 'bytes');

          if (req.method === 'OPTIONS') {
            res.statusCode = 200;
            res.end();
            return;
          }

          if (req.method === 'HEAD') {
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Length', fileSize.toString());
            res.statusCode = 200;
            res.end();
            return;
          }

          if (range) {
            const match = /bytes=(\d*)-(\d*)/.exec(range);
            if (match) {
              const start = match[1] ? parseInt(match[1], 10) : 0;
              const end = match[2] ? parseInt(match[2], 10) : fileSize - 1;
              const chunkSize = end - start + 1;
              res.statusCode = 206;
              res.setHeader('Content-Type', 'application/pdf');
              res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
              res.setHeader('Content-Length', chunkSize.toString());
              const stream = createReadStream(filePath, { start, end });
              stream.on('error', (err) => {
                console.error(`[pdf-server] stream error: ${err.message}`);
                if (!res.headersSent) res.statusCode = 500;
                res.end();
              });
              stream.pipe(res);
              return;
            }
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Length', fileSize.toString());
          const stream = createReadStream(filePath);
          stream.on('error', (err) => {
            console.error(`[pdf-server] stream error: ${err.message}`);
            if (!res.headersSent) res.statusCode = 500;
            res.end();
          });
          stream.pipe(res);
          return;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error(`[pdf-server] error serving ${url}: ${message}`);
          if (!res.headersSent) res.statusCode = 404;
          res.end('Not found');
          return;
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    pdfServerPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['offline.html'],
      manifest: {
        name: 'DayTrack · 考研408智能刷题平台',
        short_name: 'DayTrack',
        description: '考研408智能刷题：章节练习 · 错题基因诊断 · 三轮复习闭环 · AI即时解析',
        theme_color: '#0ea5e9',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        categories: ['education', 'productivity'],
        icons: [
          {
            src: '/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any'
          },
          {
            src: '/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ],
        shortcuts: [
          {
            name: '刷题练习',
            short_name: '刷题',
            url: '/practice',
            icons: [{ src: '/icon-192.svg', sizes: '192x192', type: 'image/svg+xml' }]
          },
          {
            name: '错题本',
            short_name: '错题',
            url: '/wrong-note-summary',
            icons: [{ src: '/icon-192.svg', sizes: '192x192', type: 'image/svg+xml' }]
          }
        ]
      },
      workbox: {
        cacheId: 'daytrack-v1',
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|ico|woff2?|ttf|eot)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'daytrack-images-v1',
              expiration: { maxEntries: 200, maxAgeSeconds: 30 * 24 * 60 * 60 }
            }
          },
          {
            urlPattern: /\.(?:js|css)$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'daytrack-static-v1',
              expiration: { maxEntries: 100, maxAgeSeconds: 7 * 24 * 60 * 60 }
            }
          },
          {
            urlPattern: /^https?:\/\/[^/]+\/?$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'daytrack-navigations-v1',
              expiration: { maxEntries: 10, maxAgeSeconds: 24 * 60 * 60 }
            }
          }
        ],
        dontCacheBustURLsMatching: /\.[0-9a-f]{8}\./
      }
    })
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  esbuild: {
    pure: process.env.NODE_ENV === 'production' ? ['console.log', 'console.debug'] : [],
    drop: process.env.NODE_ENV === 'production' ? ['debugger'] : [],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
      },
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-g6': ['@antv/g6'],
          'vendor-blocknote': ['@blocknote/core', '@blocknote/react', '@blocknote/mantine'],
          'vendor-pdfjs': ['pdfjs-dist'],
          'vendor-recharts': ['recharts'],
          'vendor-motion': ['framer-motion'],
          'vendor-mermaid': ['mermaid'],
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
})
