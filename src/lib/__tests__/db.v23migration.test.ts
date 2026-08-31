/**
 * v23 迁移测试:先用 v22 schema 种子旧数据,再打开真实 db 触发升级。
 * 验证:① weakPlans 旧 id 重写为 `userId:` 前缀;② tasks.linkedWeaknessPlanIds
 * 同步 remap;③ practiceRecords 全部置 syncStatus='pending'(同步回填)。
 */
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { db } from '../db';

const V22_SCHEMA = {
  practiceRecords:
    'id, questionId, userId, subject, isCorrect, answeredAt, nextReviewAt, reviewedCount',
  weakPlans:
    'id, userId, subject, knowledgePoint, errorCategory, phase, nextReviewAt, *linkedTaskIds',
  tasks:
    'id, status, priority, dueDate, createdAt, *tags, *linkedQuestionIds, *linkedWeaknessPlanIds, *linkedMaterialIds',
};

interface LegacyPlan {
  id: string;
  userId: string;
  subject: string;
  knowledgePoint: string;
  errorCategory: string;
  phase: string;
  mastery: number;
  consecutiveCorrect: number;
  consecutiveWrong: number;
  recordIds: string[];
  practiceCount: number;
  correctCount: number;
  detectedAt: number;
  lastPracticedAt: number;
  nextReviewAt: number;
}

function legacyPlan(id: string, userId: string, kp: string, cat: string): LegacyPlan {
  return {
    id,
    userId,
    subject: 'os',
    knowledgePoint: kp,
    errorCategory: cat,
    phase: 'detected',
    mastery: 0,
    consecutiveCorrect: 0,
    consecutiveWrong: 1,
    recordIds: [`rec-${id}`],
    practiceCount: 1,
    correctCount: 0,
    detectedAt: 1,
    lastPracticedAt: 1,
    nextReviewAt: 1,
  };
}

describe('db v23 迁移', () => {
  it('weakPlans 重写 userId 前缀 + tasks 引用 remap + practiceRecords 置 pending', async () => {
    // 1) 以 v22 schema 建库并写入旧格式数据
    const legacy = new Dexie('DayTrackDB');
    legacy.version(22).stores(V22_SCHEMA);
    await legacy.open();
    await legacy.table('weakPlans').bulkPut([
      legacyPlan('os-kp-cat', 'u1', 'kp', 'cat'),
      legacyPlan('os-kp2-cat2', 'u2', 'kp2', 'cat2'),
    ]);
    await legacy.table('tasks').bulkPut([
      {
        id: 't1',
        linkedWeaknessPlanIds: ['os-kp-cat'],
        createdAt: 1,
        updatedAt: 1,
        totalFocusTime: 0,
      },
    ]);
    await legacy.table('practiceRecords').bulkPut([
      {
        id: 'r1',
        questionId: 'q1',
        userId: 'u1',
        userAnswer: 'A',
        correctAnswer: 'B',
        isCorrect: false,
        subject: 'os',
        answeredAt: 1,
        reviewedCount: 0,
      },
    ]);
    legacy.close();

    // 2) 打开真实 db(声明至 v23)触发迁移
    await db.open();

    // weakPlans 旧 id → userId 前缀新 id
    const planU1 = await db.weakPlans.get('u1:os-kp-cat');
    expect(planU1).toBeDefined();
    expect(planU1!.userId).toBe('u1');
    expect(planU1!.recordIds).toEqual(['rec-os-kp-cat']);
    expect(await db.weakPlans.get('os-kp-cat')).toBeUndefined();
    // 不同用户的计划映射到各自前缀,互不串
    expect(await db.weakPlans.get('u2:os-kp2-cat2')).toBeDefined();

    // tasks 中对旧 plan id 的引用已重映射
    const task = await db.tasks.get('t1');
    expect(task!.linkedWeaknessPlanIds).toEqual(['u1:os-kp-cat']);

    // 存量练习记录全部标记 pending(历史上从未同步成功,待回填)
    const rec = await db.practiceRecords.get('r1');
    expect(rec!.syncStatus).toBe('pending');

    db.close();
  });
});
