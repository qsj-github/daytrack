import { describe, it, expect, beforeEach } from 'vitest';
import { qaHistoryService } from '../qaHistoryService';
import { db } from '../../lib/db';

describe('qaHistoryService', () => {
  beforeEach(async () => {
    await db.qaHistory.clear();
  });

  it('clearBySubject 只删除指定科目的记录，保留其他科目', async () => {
    await qaHistoryService.add({
      id: 'q1', query: '什么是二叉树', answer: '二叉树是...', sources: [], subject: '数据结构', createdAt: Date.now(),
    });
    await qaHistoryService.add({
      id: 'q2', query: '什么是进程', answer: '进程是...', sources: [], subject: '操作系统', createdAt: Date.now(),
    });
    await qaHistoryService.clearBySubject('数据结构');
    const remaining = await qaHistoryService.getAll();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.subject).toBe('操作系统');
    expect(remaining[0]!.id).toBe('q2');
  });

  it('clearBySubject 传入 undefined 时清空全部', async () => {
    await qaHistoryService.add({ id: 'q1', query: 'q1', answer: 'a1', sources: [], subject: '数据结构', createdAt: Date.now() });
    await qaHistoryService.add({ id: 'q2', query: 'q2', answer: 'a2', sources: [], subject: '操作系统', createdAt: Date.now() });
    await qaHistoryService.clearBySubject(undefined);
    const remaining = await qaHistoryService.getAll();
    expect(remaining).toHaveLength(0);
  });
});
