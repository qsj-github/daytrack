import { expect, test } from '@playwright/test';
import {
  installAuth,
  makeRecord,
  mockBackend,
  readPracticeRecords,
  seedPracticeRecords,
  syncRequests,
  waitForAppReady,
  type E2eRecord,
} from './utils';

/**
 * 同步冲刷(outbox flush)E2E
 *
 * 覆盖 Step 1 修复的三类行为:
 * 1. 200 → 整批置 synced
 * 2. 429 限流 → 瞬态:全部保持 pending,绝不误标 failed(原 bug)
 * 3. 422 批含毒丸 → 二分隔离:仅毒丸 failed,其余 synced
 *
 * 冲刷触发点:useNetworkStatus 挂载即冲刷一次(OfflineBanner 在 MasterLayout)。
 * 种子写入后 reload 触发新一轮挂载冲刷。
 */

test.beforeEach(async ({ page }) => {
  syncRequests.length = 0;
  await installAuth(page);
});

test('200 → 整批全部 synced', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/wrong-note-summary');
  await waitForAppReady(page);

  const records = [makeRecord(), makeRecord(), makeRecord()];
  await seedPracticeRecords(page, records);
  await page.reload();
  await waitForAppReady(page);

  await expect
    .poll(async () => {
      const stored = await readPracticeRecords(page, records.map(r => r.id));
      return Object.values(stored).map(r => r?.syncStatus);
    }, { timeout: 15_000 })
    .toEqual(['synced', 'synced', 'synced']);
});

test('429 限流 → 全部保持 pending,无 failed(瞬态语义)', async ({ page }) => {
  await mockBackend(page, { decideSyncStatus: () => 429 });
  await page.goto('/wrong-note-summary');
  await waitForAppReady(page);

  const records = [makeRecord(), makeRecord()];
  await seedPracticeRecords(page, records);
  await page.reload();
  await waitForAppReady(page);

  // 至少一次冲刷请求实际发出(429 来自服务端而非未触发)
  await expect
    .poll(() => syncRequests.length, { timeout: 15_000 })
    .toBeGreaterThanOrEqual(1);

  // 等待一小段时间确认没有 failed 标记被写入
  await page.waitForTimeout(1500);
  const stored = await readPracticeRecords(page, records.map(r => r.id));
  const statuses = Object.values(stored).map(r => r?.syncStatus);
  expect(statuses).toEqual(['pending', 'pending']);
});

test('422 批含毒丸 → 二分隔离:仅毒丸 failed,其余 synced', async ({ page }) => {
  const poisonId = 'e2e-poison';
  await mockBackend(page, {
    decideSyncStatus: recs => (recs.some(r => r.client_id === poisonId) ? 422 : 200),
  });
  await page.goto('/wrong-note-summary');
  await waitForAppReady(page);

  const normal = [makeRecord(), makeRecord(), makeRecord()];
  const records: E2eRecord[] = [...normal, makeRecord({ id: poisonId })];
  await seedPracticeRecords(page, records);
  await page.reload();
  await waitForAppReady(page);

  await expect
    .poll(async () => {
      const stored = await readPracticeRecords(page, records.map(r => r.id));
      return Object.values(stored).map(r => r?.syncStatus);
    }, { timeout: 20_000 })
    .toEqual(['synced', 'synced', 'synced', 'failed']);
});

test('未登录(userId=main)的记录不冲刷,登录用户记录正常上报', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/wrong-note-summary');
  await waitForAppReady(page);

  const mine = makeRecord();
  const foreign = makeRecord({ userId: 'main' });
  await seedPracticeRecords(page, [mine, foreign]);
  await page.reload();
  await waitForAppReady(page);

  await expect
    .poll(async () => {
      const stored = await readPracticeRecords(page, [mine.id, foreign.id]);
      return [stored[mine.id]?.syncStatus, stored[foreign.id]?.syncStatus];
    }, { timeout: 15_000 })
    .toEqual(['synced', 'pending']);

  const postedIds = syncRequests.flat().map(r => r.client_id);
  expect(postedIds).toContain(mine.id);
  expect(postedIds).not.toContain(foreign.id);
});
