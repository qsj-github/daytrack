import { expect, test } from '@playwright/test';
import {
  installAuth,
  makeRecord,
  mockBackend,
  readPracticeRecords,
  seedPracticeRecords,
  waitForAppReady,
} from './utils';

/**
 * 错题删除/撤销 E2E
 *
 * 覆盖 Step 4 接通的闭环:
 * 1. 管理页卡片删除 → 记录从 IndexedDB 消失
 * 2. toast「撤销」→ undoDelete 恢复记录(IndexedDB 与列表均回归)
 * 3. 不点撤销 → 记录保持删除态
 */

test.beforeEach(async ({ page }) => {
  await installAuth(page);
  await mockBackend(page);
});

test('删除 → toast 撤销 → 记录恢复', async ({ page }) => {
  const record = makeRecord({ questionId: 'e2e-wrong-q-1', id: 'e2e-wrong-rec-1' });
  await page.goto('/wrong-note-summary');
  await waitForAppReady(page);
  await seedPracticeRecords(page, [record]);
  await page.reload();
  await waitForAppReady(page);

  // 切到管理视图,卡片以 questionId 兜底渲染(题目库中无此题)
  await page.getByRole('button', { name: '管理' }).click();
  await expect(page.getByText('e2e-wrong-q-1')).toBeVisible();

  // 展开卡片 → 点「删除记录」
  await page.getByText('e2e-wrong-q-1').click();
  await page.getByRole('button', { name: '删除记录' }).click();

  // toast 出现且带「撤销」按钮(react-hot-toast 容器带 role="status")
  const toast = page.getByRole('status', { hasText: '已删除 1 条错题记录' });
  await expect(toast).toBeVisible();
  await expect(toast.getByRole('button', { name: '撤销' })).toBeVisible();

  // 记录已从 IndexedDB 删除
  let stored = await readPracticeRecords(page, [record.id]);
  expect(stored[record.id]).toBeUndefined();

  // 点撤销 → 记录恢复落库且列表重新渲染
  await toast.getByRole('button', { name: '撤销' }).click();
  await expect
    .poll(async () => {
      stored = await readPracticeRecords(page, [record.id]);
      return stored[record.id] !== undefined;
    })
    .toBe(true);
  await expect(page.getByText('e2e-wrong-q-1')).toBeVisible();
});

test('删除后不撤销 → 记录保持删除态', async ({ page }) => {
  const record = makeRecord({ questionId: 'e2e-wrong-q-2', id: 'e2e-wrong-rec-2' });
  await page.goto('/wrong-note-summary');
  await waitForAppReady(page);
  await seedPracticeRecords(page, [record]);
  await page.reload();
  await waitForAppReady(page);

  await page.getByRole('button', { name: '管理' }).click();
  await page.getByText('e2e-wrong-q-2').click();
  await page.getByRole('button', { name: '删除记录' }).click();

  await expect(page.getByText('已删除 1 条错题记录')).toBeVisible();

  // 等待 toast 自动消失(6s duration),期间不点撤销
  await page.waitForTimeout(8000);
  const stored = await readPracticeRecords(page, [record.id]);
  expect(stored[record.id]).toBeUndefined();
  await expect(page.getByText('e2e-wrong-q-2')).not.toBeVisible();
});
