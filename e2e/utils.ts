import type { Page, Route } from '@playwright/test';

/**
 * E2E 共享工具
 *
 * - installAuth:在页面脚本执行前写入 daytrack-auth localStorage(UI 登录态),
 *   规避真实登录流程;Cookie 会话由 mockBackend 的 /api/auth/me 200 背书
 * - mockBackend:拦截全部 http://localhost:3001/** 请求,跨域 fetch 的
 *   CORS 预检与响应头由 fulfillJson 统一补齐
 * - seedPracticeRecords / readPracticeRecords:通过原生 IndexedDB API
 *   读写 DayTrackDB(与 Dexie 并存于同一 origin,重载后由 Dexie 读到)
 */

export const APP_BASE = 'http://localhost:5173';
export const API_ORIGIN = 'http://localhost:3001';
export const TEST_USER_ID = '1';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': APP_BASE,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

function fulfillJson(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
    headers: CORS_HEADERS,
  });
}

/** 预置登录 UI 态(zustand persist 格式),每次导航前都会执行 */
export async function installAuth(page: Page): Promise<void> {
  await page.addInitScript((userId) => {
    localStorage.setItem('daytrack-auth', JSON.stringify({
      version: 1,
      state: {
        currentUser: {
          id: userId,
          username: 'e2e-user',
          role: 'user',
          nickname: 'E2E用户',
          avatar: '🧙',
          createdAt: 1,
        },
        isAuthenticated: true,
        isPaid: false,
        paidUntil: null,
      },
    }));
  }, TEST_USER_ID);
}

export interface SyncRequestBody {
  records?: { client_id?: string }[];
}

export interface MockBackendOptions {
  /** 按同步请求体决定响应状态码(默认 200) */
  decideSyncStatus?: (records: { client_id?: string }[]) => number;
}

/** 每次同步 POST 的请求体快照(按到达顺序) */
export const syncRequests: { client_id?: string }[][] = [];

export async function mockBackend(page: Page, opts: MockBackendOptions = {}): Promise<void> {
  await page.route(`${API_ORIGIN}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') {
      // 跨域带凭证 fetch 的 CORS 预检
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    const path = new URL(req.url()).pathname;
    if (path === '/api/auth/me') {
      await fulfillJson(route, 200, {
        id: 1,
        username: 'e2e-user',
        nickname: 'E2E用户',
        is_paid: false,
        is_admin: false,
        role: 'user',
      });
      return;
    }
    if (path === '/api/payment/status') {
      await fulfillJson(route, 200, { is_paid: false, paid_until: null });
      return;
    }
    if (path === '/api/sync/practice') {
      const body = req.postDataJSON() as SyncRequestBody | null;
      const records = body?.records ?? [];
      syncRequests.push(records);
      const status = opts.decideSyncStatus?.(records) ?? 200;
      await fulfillJson(route, status, { status: 'success', inserted: records.length, skipped: 0, updated: 0 });
      return;
    }
    await fulfillJson(route, 200, {});
  });
}

/** 与 src/types PracticeRecord 字段兼容的最小种子结构 */
export interface E2eRecord {
  id: string;
  questionId: string;
  userId: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  subject: string;
  source: string;
  answeredAt: number;
  reviewedCount: number;
  syncStatus?: string;
}

export function makeRecord(overrides: Partial<E2eRecord> = {}): E2eRecord {
  const i = Math.floor(Math.random() * 1_000_000);
  return {
    id: `e2e-rec-${i}`,
    questionId: `e2e-q-${i}`,
    userId: TEST_USER_ID,
    userAnswer: 'B',
    correctAnswer: 'A',
    isCorrect: false,
    subject: 'e2e-subject',
    source: 'exam',
    answeredAt: Date.now(),
    reviewedCount: 0,
    syncStatus: 'pending',
    ...overrides,
  };
}

/** 通过原生 IndexedDB API 写入种子记录(需在应用首帧渲染后调用,确保 Dexie 已完成建库/升级) */
export async function seedPracticeRecords(page: Page, records: E2eRecord[]): Promise<void> {
  await page.evaluate(async (recs) => {
    const openReq = indexedDB.open('DayTrackDB');
    const idb = await new Promise<IDBDatabase>((resolve, reject) => {
      openReq.onsuccess = () => resolve(openReq.result);
      openReq.onerror = () => reject(openReq.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction('practiceRecords', 'readwrite');
      const store = tx.objectStore('practiceRecords');
      for (const r of recs) store.put(r);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  }, records);
}

/** 读取指定 id 的完整记录(断言删除/撤销的落库结果) */
export async function readPracticeRecords(
  page: Page,
  ids: string[],
): Promise<Record<string, { syncStatus?: string } | undefined>> {
  return page.evaluate(async (recordIds) => {
    const openReq = indexedDB.open('DayTrackDB');
    const idb = await new Promise<IDBDatabase>((resolve, reject) => {
      openReq.onsuccess = () => resolve(openReq.result);
      openReq.onerror = () => reject(openReq.error);
    });
    const result = await new Promise<Record<string, { syncStatus?: string } | undefined>>((resolve, reject) => {
      const tx = idb.transaction('practiceRecords', 'readonly');
      const store = tx.objectStore('practiceRecords');
      const found: Record<string, { syncStatus?: string } | undefined> = {};
      const reads = recordIds.map(
        id =>
          new Promise<void>(res => {
            const getReq = store.get(id);
            getReq.onsuccess = () => {
              found[id] = getReq.result as { syncStatus?: string } | undefined;
              res();
            };
            getReq.onerror = () => res();
          }),
      );
      void Promise.all(reads).then(() => resolve(found));
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
    return result;
  }, ids);
}

/** 应用就绪标志:错题本页「管理」Tab 可见(此时 Dexie 已完成打开) */
export async function waitForAppReady(page: Page): Promise<void> {
  await page.getByRole('button', { name: /管理/ }).waitFor({ state: 'visible' });
}
