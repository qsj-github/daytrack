import { describe, it, expect, beforeEach } from 'vitest';
import type { AiExplanation } from '../../types';

describe('AiExplanation 类型', () => {
  it('AiExplanation 含 expiresAt 和 sources 字段', () => {
    const exp: AiExplanation = {
      id: 'exp-1',
      questionId: 'q-1',
      explanation: '解析内容',
      knowledgePoint: '',
      createdAt: Date.now(),
      expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
      sources: ['[教材:进程管理] xxx'],
    };
    expect(exp.expiresAt).toBeGreaterThan(exp.createdAt);
    expect(Array.isArray(exp.sources)).toBe(true);
  });

  it('AiExplanation userAnswer 字段可选', () => {
    const exp: AiExplanation = {
      id: 'exp-2',
      questionId: 'q-2',
      explanation: '解析',
      knowledgePoint: '',
      createdAt: Date.now(),
      expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
    };
    expect(exp.userAnswer).toBeUndefined();
  });
});

import { db } from '../db';

describe('Dexie v21 textbook tables', () => {
  beforeEach(async () => {
    await db.chapterProgress.clear();
    await db.textbookCache.clear();
  });

  it('chapterProgress 支持按 userId+subjectId 查询', async () => {
    const now = Date.now();
    await db.chapterProgress.add({
      id: 'user1:wangdao-structures:ds-1.1-concept',
      userId: 'user1',
      subjectId: 'wangdao-structures',
      nodeId: 'ds-1.1-concept',
      status: 'reading',
      lastReadAt: now,
      readingMs: 5000,
      scrollPosition: 0.3,
      createdAt: now,
      updatedAt: now,
    });

    const result = await db.chapterProgress
      .where({ userId: 'user1', subjectId: 'wangdao-structures' })
      .toArray();
    expect(result.length).toBe(1);
    expect(result[0].nodeId).toBe('ds-1.1-concept');
    expect(result[0].status).toBe('reading');
  });

  it('textbookCache 按 nodeId 索引', async () => {
    await db.textbookCache.add({
      nodeId: 'ds-1.1-concept',
      subject: 'wangdao-structures',
      response: { chunks: [], total: 0, has_more: false, node_id: 'ds-1.1-concept' },
      fetchedAt: Date.now(),
    });

    const entry = await db.textbookCache.get('ds-1.1-concept');
    expect(entry?.subject).toBe('wangdao-structures');
  });

  it('textbookCache 复合主键避免重复', async () => {
    const entry = {
      nodeId: 'ds-1.1-concept',
      subject: 'wangdao-structures',
      response: { chunks: [], total: 0, has_more: false, node_id: 'ds-1.1-concept' },
      fetchedAt: Date.now(),
    };
    await db.textbookCache.add(entry);
    await expect(db.textbookCache.add(entry)).rejects.toThrow();
  });
});
