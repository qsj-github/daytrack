import { defineConfig } from '@playwright/test';

/**
 * E2E 测试配置
 *
 * - 只跑 Chromium(单浏览器,聚焦行为回归而非跨浏览器矩阵)
 * - webServer 拉起 Vite dev server(复用已运行实例)
 * - 后端不依赖真实 uvicorn:所有 http://localhost:3001/** 请求由
 *   page.route 在浏览器侧 mock(见 e2e/utils.ts mockBackend)
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // workers=1:同一 dev server 下串行跑,避免 IndexedDB/限流窗口互相干扰
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
