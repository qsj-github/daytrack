/**
 * 任务到期提醒回归测试。
 * 背景：reminderService 原先只覆盖 SM-2 复习与补弱计划两类，tasks.dueDate
 * 无任何提醒路径；现补第三类（未完成任务且 dueDate ≤ 明天），浏览器通知文案
 * 区分"仅复习"与"复习 + 到期任务"两种组合。
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { getTodayReminders, checkAndNotify } from '../reminderService';
import { db } from '../../lib/db';
import type { Task } from '../../types';

const { mockSendNotification } = vi.hoisted(() => ({ mockSendNotification: vi.fn() }));

// jsdom 无 Notification API，注入可控 stub
type NotificationPermissionStr = 'granted' | 'denied' | 'default';
const notificationStub = {
  permission: 'granted' as NotificationPermissionStr,
  requestPermission: vi.fn(async (): Promise<NotificationPermissionStr> => 'granted'),
};

beforeEach(async () => {
  await db.tasks.clear();
  await db.practiceRecords.clear();
  await db.weakPlans.clear();
  mockSendNotification.mockClear();
  vi.stubGlobal('Notification', class {
    static permission = notificationStub.permission;
    static requestPermission = notificationStub.requestPermission;
    constructor(_title: string, _opts?: NotificationOptions) { mockSendNotification(_title, _opts); }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: '整理错题',
    status: 'todo',
    priority: 'medium',
    dueDate: '2026-01-01',
    totalFocusTime: 0,
    tags: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

function isoOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('任务到期提醒', () => {
  it('未完成任务 dueDate ≤ 明天时生成 task 提醒', async () => {
    await db.tasks.bulkAdd([
      makeTask({ id: 't-due', dueDate: isoOffset(0) }),
      makeTask({ id: 't-future', dueDate: isoOffset(30) }),   // 太远，不提醒
      makeTask({ id: 't-done', dueDate: isoOffset(0), status: 'done' }), // 已完成
      makeTask({ id: 't-null', dueDate: null }),               // 无截止日期
    ]);

    const reminders = await getTodayReminders('u1');
    const taskReminders = reminders.filter(r => r.type === 'task');

    expect(taskReminders).toHaveLength(1);
    expect(taskReminders[0]!.taskId).toBe('t-due');
    expect(taskReminders[0]!.body).toContain('整理错题');
  });

  it('仅有到期任务、无复习项时：文案只提到期任务', async () => {
    await db.tasks.add(makeTask({ id: 't-due', dueDate: isoOffset(0) }));

    const reminders = await checkAndNotify('u1');
    expect(reminders.filter(r => r.type === 'task')).toHaveLength(1);
    expect(mockSendNotification).toHaveBeenCalledWith(
      'DayTrack 复习提醒',
      expect.objectContaining({ body: '你有 1 项到期任务' }),
    );
  });

  it('混合场景：通知合并统计复习项与到期任务', async () => {
    await db.tasks.add(makeTask({ id: 't-due', dueDate: isoOffset(0) }));
    await db.practiceRecords.add({
      id: 'r-due',
      questionId: 'q1',
      userId: 'u1',
      userAnswer: 'A',
      correctAnswer: 'B',
      isCorrect: false,
      subject: '数据结构',
      source: 'exam',
      answeredAt: Date.now(),
      reviewedCount: 1,
      nextReviewAt: Date.now(),
    });

    const reminders = await checkAndNotify('u1');
    expect(reminders).toHaveLength(2);
    expect(mockSendNotification).toHaveBeenCalledWith(
      'DayTrack 复习提醒',
      expect.objectContaining({ body: '你有 1 项待复习内容与 1 项到期任务' }),
    );
  });

  it('无到期任务时保持原文案', async () => {
    await db.practiceRecords.add({
      id: 'r-due-only',
      questionId: 'q1',
      userId: 'u1',
      userAnswer: 'A',
      correctAnswer: 'B',
      isCorrect: false,
      subject: '数据结构',
      source: 'exam',
      answeredAt: Date.now(),
      reviewedCount: 1,
      nextReviewAt: Date.now(),
    });

    await checkAndNotify('u1');
    expect(mockSendNotification).toHaveBeenCalledWith(
      'DayTrack 复习提醒',
      expect.objectContaining({ body: '你有 1 项待复习内容' }),
    );
  });
});
