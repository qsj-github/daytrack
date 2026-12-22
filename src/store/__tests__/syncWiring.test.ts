import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getDbForUser } from '@/lib/db';
import { useAuthStore } from '@/store/useAuthStore';
import { useQuestionNoteStore } from '@/store/useQuestionNoteStore';
import { useQuestionMarkStore } from '@/store/useQuestionMarkStore';
import { useWrongNoteStore } from '@/store/useWrongNoteStore';
import { mergeLocalDataIntoCurrentUser } from '@/services/localDataMerge';
import { getQueuedEntityDeletes, __clearQueuedEntityDeletesForTests } from '@/services/sync/entitySync';
import type { PracticeRecord, User, WeaknessPlan } from '@/types';

vi.mock('@/services/api', () => ({ api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

/**
 * 实体同步的 store 接线验证：
 * 未登录（isAuthenticated=false）环境下冲刷/清除服务端副本均不触网，
 * 因此墓碑队列与 syncStatus 的落库结果可精确断言。
 */
function setCurrentUser(userId: string): void {
  useAuthStore.setState({ currentUser: { id: userId } as unknown as User });
}

function makeRecord(id: string, userId: string, syncStatus: 'synced' | 'pending' = 'synced'): PracticeRecord {
  return {
    id,
    questionId: 'q1',
    userId,
    userAnswer: 'A',
    correctAnswer: 'B',
    isCorrect: false,
    subject: '数据结构',
    source: 'exam',
    answeredAt: 111,
    reviewedCount: 0,
    syncStatus,
  } as unknown as PracticeRecord;
}

function makePlan(id: string, userId: string, recordIds: string[]): WeaknessPlan {
  return {
    id,
    userId,
    subject: '数据结构',
    knowledgePoint: '二叉树',
    errorCategory: 'concept-forgotten',
    phase: 'learning',
    mastery: 40,
    consecutiveCorrect: 0,
    consecutiveWrong: 1,
    recordIds,
    practiceCount: 1,
    correctCount: 0,
    detectedAt: 1000,
    lastPracticedAt: 2000,
    nextReviewAt: 3000,
    updatedAt: 2000,
    syncStatus: 'synced',
  };
}

async function clearAll(): Promise<void> {
  await Promise.all([
    db.practiceRecords.clear(),
    db.errorGenes.clear(),
    db.weakPlans.clear(),
    db.practiceSessions.clear(),
    db.tasks.clear(),
    db.questionNotes.clear(),
    db.questionMarks.clear(),
  ]);
  localStorage.clear();
}

describe('题目笔记 store 同步接线', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await clearAll();
    setCurrentUser('u1');
  });

  it('saveNote 落库即 pending', async () => {
    const note = await useQuestionNoteStore.getState().saveNote('q1', '我的笔记');
    expect(note.syncStatus).toBe('pending');
    expect((await db.questionNotes.get(note.id))?.syncStatus).toBe('pending');

    // 更新保持 pending 且推进 updatedAt
    const updated = await useQuestionNoteStore.getState().saveNote('q1', '改过的笔记');
    expect(updated.id).toBe(note.id);
    expect(updated.updatedAt).toBeGreaterThanOrEqual(note.updatedAt);
    expect((await db.questionNotes.get(note.id))?.content).toBe('改过的笔记');
  });

  it('deleteNote 删除本地并入墓碑队列；main 名下不入队', async () => {
    const note = await useQuestionNoteStore.getState().saveNote('q1', '将删除');
    await useQuestionNoteStore.getState().deleteNote('q1');
    expect(await db.questionNotes.get(note.id)).toBeUndefined();
    expect(getQueuedEntityDeletes('u1')).toEqual([
      { type: 'question_note', id: note.id, at: expect.any(Number) },
    ]);

    setCurrentUser('main');
    const mainNote = await useQuestionNoteStore.getState().saveNote('q2', '未登录笔记');
    await useQuestionNoteStore.getState().deleteNote('q2');
    expect(getQueuedEntityDeletes('main')).toEqual([]);
    expect(getQueuedEntityDeletes('u1')).toEqual([
      { type: 'question_note', id: note.id, at: expect.any(Number) },
    ]);
    void mainNote;
  });
});

describe('题目标记 store 同步接线', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await clearAll();
    setCurrentUser('u1');
  });

  it('toggleMark 添加即 pending；再 toggle 删除并入墓碑队列', async () => {
    await useQuestionMarkStore.getState().toggleMark('q1', 'bookmark', '数据结构', '第一章');
    const mark = await db.questionMarks.get('u1-q1-bookmark');
    expect(mark?.syncStatus).toBe('pending');
    expect(getQueuedEntityDeletes('u1')).toEqual([]);

    await useQuestionMarkStore.getState().toggleMark('q1', 'bookmark', '数据结构', '第一章');
    expect(await db.questionMarks.get('u1-q1-bookmark')).toBeUndefined();
    expect(getQueuedEntityDeletes('u1')).toEqual([
      { type: 'question_mark', id: 'u1-q1-bookmark', at: expect.any(Number) },
    ]);
  });
});

describe('错题删除/撤销的计划同步接线', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await clearAll();
    setCurrentUser('u1');
  });

  it('deleteRecord 清空计划时删除并入墓碑队列；undoDelete 恢复为 pending 并清墓碑', async () => {
    const record = makeRecord('r1', 'u1');
    await db.practiceRecords.put(record);
    await db.weakPlans.put(makePlan('u1:ds-二叉树-concept-forgotten', 'u1', ['r1']));
    useWrongNoteStore.setState({ records: [record] });

    await useWrongNoteStore.getState().deleteRecord('r1');
    expect(await db.practiceRecords.get('r1')).toBeUndefined();
    expect(await db.weakPlans.get('u1:ds-二叉树-concept-forgotten')).toBeUndefined();
    expect(getQueuedEntityDeletes('u1')).toEqual([
      { type: 'weak_plan', id: 'u1:ds-二叉树-concept-forgotten', at: expect.any(Number) },
    ]);

    const undone = await useWrongNoteStore.getState().undoDelete();
    expect(undone).toBe(true);
    // 记录曾 synced → 撤销后置回 pending 重推
    expect((await db.practiceRecords.get('r1'))?.syncStatus).toBe('pending');
    const restored = await db.weakPlans.get('u1:ds-二叉树-concept-forgotten');
    expect(restored?.recordIds).toEqual(['r1']);
    expect(restored?.syncStatus).toBe('pending');
    expect(restored?.updatedAt).toBeGreaterThan(2000);
    expect(getQueuedEntityDeletes('u1')).toEqual([]);
  });

  it('deleteRecord 仅削减 recordIds 时计划保留并置 pending，不入墓碑队列', async () => {
    const record = makeRecord('r1', 'u1');
    await db.practiceRecords.put(record);
    await db.weakPlans.put(makePlan('u1:ds-二叉树-concept-forgotten', 'u1', ['r1', 'r2']));
    useWrongNoteStore.setState({ records: [record] });

    await useWrongNoteStore.getState().deleteRecord('r1');
    const plan = await db.weakPlans.get('u1:ds-二叉树-concept-forgotten');
    expect(plan?.recordIds).toEqual(['r2']);
    expect(plan?.syncStatus).toBe('pending');
    expect(plan?.updatedAt).toBeGreaterThan(2000);
    expect(getQueuedEntityDeletes('u1')).toEqual([]);
  });
});

describe('localDataMerge 实体合并', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await clearAll();
  });

  it('main 名下笔记/标记/计划改归属并置 pending；标记 id 重写为账号前缀', async () => {
    await db.practiceRecords.put(makeRecord('r-main', 'main', 'pending'));
    await db.weakPlans.put({ ...makePlan('main:ds-二叉树-concept-forgotten', 'main', ['r-main']), syncStatus: undefined, updatedAt: undefined } as unknown as WeaknessPlan);
    await db.questionNotes.put({
      id: 'n-main', questionId: 'q1', userId: 'main', content: '未登录笔记', createdAt: 1, updatedAt: 2, syncStatus: undefined,
    } as never);
    await db.questionMarks.put({
      id: 'main-q1-bookmark', questionId: 'q1', userId: 'main', type: 'bookmark', subject: '数据结构', createdAt: 5, syncStatus: undefined,
    } as never);

    const merged = await mergeLocalDataIntoCurrentUser('u1');
    expect(merged).toBe(1);

    // D5：合并目标是独立用户库 DayTrackDB__user_u1；游客库中已迁移行被清理
    const userDb = getDbForUser('u1');
    try {
      expect((await userDb.practiceRecords.get('r-main'))?.userId).toBe('u1');

      const plan = await userDb.weakPlans.get('u1:数据结构-二叉树-concept-forgotten');
      expect(plan?.userId).toBe('u1');
      expect(plan?.syncStatus).toBe('pending');
      expect(plan?.updatedAt).toBeGreaterThan(0);
      expect(await userDb.weakPlans.get('main:ds-二叉树-concept-forgotten')).toBeUndefined();

      const note = await userDb.questionNotes.get('n-main');
      expect(note?.userId).toBe('u1');
      expect(note?.syncStatus).toBe('pending');

      const mark = await userDb.questionMarks.get('u1-q1-bookmark');
      expect(mark?.userId).toBe('u1');
      expect(mark?.syncStatus).toBe('pending');
      expect(await userDb.questionMarks.get('main-q1-bookmark')).toBeUndefined();

      // 游客库旧行已删除，避免下次登录重复合并
      expect(await db.practiceRecords.get('r-main')).toBeUndefined();
      expect(await db.weakPlans.get('main:ds-二叉树-concept-forgotten')).toBeUndefined();
      expect(await db.questionNotes.get('n-main')).toBeUndefined();
      expect(await db.questionMarks.get('main-q1-bookmark')).toBeUndefined();
    } finally {
      await userDb.delete();
    }

    __clearQueuedEntityDeletesForTests('u1');
  });
});
