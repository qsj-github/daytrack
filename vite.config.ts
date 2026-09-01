import { defineConfig, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'

// 构建期注入应用版本（错误上报版本归因用），声明见 src/vite-env.d.ts
const appVersion = (JSON.parse(readFileSync('package.json', 'utf-8')) as { version: string }).version

// Vite plugin to stream large PDF files directly via Node.js fs.createReadStream.
// Sandbox environments kill standalone Python servers; integrating PDF serving
// into the Vite dev server keeps everything in one Node.js process and avoids
// CryptnetUrlCache restrictions that crash the server on large file reads.
function pdfServerPlugin(): Plugin {
  const PDF_DIR = resolve(fileURLToPath(new URL('./public/data/textbooks', import.meta.url)));
  const PDF_ROUTE_PREFIX = '/data/textbooks/';
  // 用于路径遍历防护：解析后的 PDF_DIR 末尾加分隔符，确保 startsWith 校验精确
  const PDF_DIR_PREFIX = PDF_DIR.endsWith(sep) ? PDF_DIR : PDF_DIR + sep;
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
          const filePath = resolve(PDF_DIR, filename);
          // 路径遍历防护：解析后的绝对路径必须在 PDF_DIR 内
          // 防止 ../../../etc/secrets.pdf 等攻击读取目录外文件
          if (!filePath.startsWith(PDF_DIR_PREFIX)) {
            res.statusCode = 403;
            res.end('Forbidden');
            return;
          }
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
              const startStr = match[1];
              const endStr = match[2];
              let start: number;
              let end: number;
              if (startStr === '' && endStr !== '') {
                // 后缀长度范围：bytes=-N 表示文件最后 N 字节
                const suffixLen = parseInt(endStr, 10);
                if (suffixLen <= 0 || suffixLen > fileSize) {
                  start = 0;
                } else {
                  start = fileSize - suffixLen;
                }
                end = fileSize - 1;
              } else {
                start = startStr ? parseInt(startStr, 10) : 0;
                end = endStr ? parseInt(endStr, 10) : fileSize - 1;
                // 越界保护：end 超过文件末尾时截断，避免 Content-Length 大于实际数据导致客户端卡死
                if (end >= fileSize) end = fileSize - 1;
              }
              // 无效范围：start 超过文件末尾或 start > end
              if (start >= fileSize || start > end || start < 0) {
                res.statusCode = 416;
                res.setHeader('Content-Range', `bytes */${fileSize}`);
                res.end();
                return;
              }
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
  // __APP_VERSION__：错误上报版本归因（src/services/errorReporter.ts），
  // dev 与 build 均从 package.json version 注入；类型声明见 src/vite-env.d.ts
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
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
        // 预缓存策略决策（勿轻改）：真题/教材 chunk 虽有 import() 懒加载入口，
        // 但 HomePage 挂载即 preloadExamCounts() 全量加载 33 份真题（index.ts ensureExamsLoaded），
        // 预缓存让这 ~10MB 数据走缓存而非网络，实现首页秒开 + 完全离线。
        // 若改为运行时缓存，首访会变成 10MB 网络突发且离线首访直接失败；
        // 预缓存按 hash 增量更新（内容不变的 chunk 不重下），重复流量可控。
        //
        // 预缓存重估实测（2026-08，npm run build + sw.js manifest 解析）：
        // 145 条 / 17.1 MiB（17482 KiB）——真题 chunk 38 个 8.4 MiB + vendor 7 个
        // 4.2 MiB（g6/blocknote/mermaid/recharts/pdfjs/react/motion）+ mermaid 周边
        // 依赖 5 个 1.4 MiB + main 1.0 MiB + 路由懒加载 11 个 0.4 MiB + 共享/杂项
        // ~1.6 MiB + html/css/字体/图标若干小项。图片/PDF/原始 JSON 贡献为 0：
        // 题图 792 张 14.1MB 是 .jpg 不匹配 glob，走下方 CacheFirst 运行时缓存；
        // 题库 JSON 已编译进 exam chunk（JS 模块）；pdfjs-viewer 被 globIgnores 排除；
        // pdf.worker 的 .mjs 不匹配 glob。结论：维持全量预缓存——重估确认现有
        // 设计按预期工作，构成以真题 chunk + vendor 为主，无失控面。
        cacheId: 'daytrack-v1',
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // pdfjs-viewer 为部署时才放置的查看器资源（目录已 gitignore），
        // 排除预缓存，防止其升级出现 .js 产物时整包（~19MB）进入 SW 预缓存
        globIgnores: ['**/pdfjs-viewer/**'],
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
