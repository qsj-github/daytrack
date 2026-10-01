import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '../../lib/db';

// vi.mock 是 hoisted，会在所有 import 之前执行，确保 aiExplanationService 内部
// 引用的 ragExplainStream / QuotaError 也是被 mock 的版本。
vi.mock('../rag/streamService', () => ({
  ragExplainStream: vi.fn(),
  QuotaError: class QuotaError extends Error {
    used = 0;
    limit = 0;
    resetAt = '';
    upgradeHint: string | null = null;
    toUserMessage() {
      return '';
    }
  },
}));

import { getExplanation, refreshExplanation, sweepExpiredExplanations } from '../aiExplanationService';
import { ragExplainStream } from '../rag/streamService';

const mockQuestion = {
  questionId: 'q-test-1',
  text: '测试题',
  options: ['A. 选项1', 'B. 选项2'],
  answer: 'A',
  userAnswer: 'B',
  subject: 'os',
  chapter: '进程管理',
};

describe('aiExplanationService', () => {
  beforeEach(async () => {
    await db.aiExplanations.clear();
    vi.mocked(ragExplainStream).mockReset();
  });

  it('缓存未过期时直接返回缓存结果，不调用 RAG', async () => {
    const now = Date.now();
    await db.aiExplanations.put({
      id: 'exp-existing',
      questionId: mockQuestion.questionId,
      userAnswer: mockQuestion.userAnswer,
      explanation: '缓存的解析',
      knowledgePoint: '',
      sources: ['[教材:x] xxx'],
      createdAt: now,
      expiresAt: now + 7 * 24 * 3600 * 1000,
    });

    const result = await getExplanation(mockQuestion);
    expect(result.fromCache).toBe(true);
    expect(result.explanation).toBe('缓存的解析');
    expect(ragExplainStream).not.toHaveBeenCalled();
  });

  it('L0：题库自带解析优先返回，不调用 RAG 也不写缓存', async () => {
    const result = await getExplanation({ ...mockQuestion, explanation: '标准答案解析' });
    expect(result.explanation).toBe('标准答案解析');
    expect(result.fromCache).toBe(true);
    expect(ragExplainStream).not.toHaveBeenCalled();
    expect(await db.aiExplanations.count()).toBe(0); // 自带解析无需落缓存
  });

  it('L0：自带解析为空串/纯空白时仍走缓存与 RAG 路径', async () => {
    await getExplanation({ ...mockQuestion, explanation: '   ' });
    // 无缓存 → 走 RAG 生成
    expect(ragExplainStream).toHaveBeenCalledTimes(1);
  });

  it('缓存过期后重新生成并写入新缓存', async () => {
    await db.aiExplanations.put({
      id: 'exp-old',
      questionId: mockQuestion.questionId,
      userAnswer: mockQuestion.userAnswer,
      explanation: '旧解析',
      knowledgePoint: '',
      createdAt: 1000,
      expiresAt: 2000,
    });

    vi.mocked(ragExplainStream).mockResolvedValue({
      explanation: '新解析',
      sources: [{ text: 'xxx', score: 0.9, collection: 'textbook', metadata: {} }],
    });

    const result = await getExplanation(mockQuestion);
    expect(result.fromCache).toBe(false);
    expect(result.explanation).toBe('新解析');

    const cached = await db.aiExplanations.where('questionId').equals(mockQuestion.questionId).first();
    expect(cached?.explanation).toBe('新解析');
    expect(cached?.expiresAt).toBeGreaterThan(Date.now());
  });

  it('同题不同用户答案分别缓存', async () => {
    const now = Date.now();
    await db.aiExplanations.put({
      id: 'exp-A',
      questionId: mockQuestion.questionId,
      userAnswer: 'A',
      explanation: '答 A 的解析',
      knowledgePoint: '',
      createdAt: now,
      expiresAt: now + 7 * 24 * 3600 * 1000,
    });
    await db.aiExplanations.put({
      id: 'exp-B',
      questionId: mockQuestion.questionId,
      userAnswer: 'B',
      explanation: '答 B 的解析',
      knowledgePoint: '',
      createdAt: now,
      expiresAt: now + 7 * 24 * 3600 * 1000,
    });

    const resultA = await getExplanation({ ...mockQuestion, userAnswer: 'A' });
    const resultB = await getExplanation({ ...mockQuestion, userAnswer: 'B' });
    expect(resultA.explanation).toBe('答 A 的解析');
    expect(resultB.explanation).toBe('答 B 的解析');
  });

  it('refresh 方法忽略缓存强制重新生成', async () => {
    await db.aiExplanations.put({
      id: 'exp-existing',
      questionId: mockQuestion.questionId,
      userAnswer: mockQuestion.userAnswer,
      explanation: '旧缓存',
      knowledgePoint: '',
      createdAt: Date.now(),
      expiresAt: Date.now() + 7 * 24 * 3600 * 1000,
    });

    vi.mocked(ragExplainStream).mockResolvedValue({ explanation: '刷新后的解析', sources: [] });

    const result = await refreshExplanation(mockQuestion);
    expect(result.fromCache).toBe(false);
    expect(result.explanation).toBe('刷新后的解析');
  });

  it('RAG 失败时返回 failed=true 不抛异常', async () => {
    vi.mocked(ragExplainStream).mockRejectedValue(new Error('网络错误'));

    const result = await getExplanation(mockQuestion);
    expect(result.failed).toBe(true);
    expect(result.explanation).toBe('');
  });

  it('RAG 失败时不删除已有缓存', async () => {
    await db.aiExplanations.put({
      id: 'exp-old',
      questionId: mockQuestion.questionId,
      userAnswer: mockQuestion.userAnswer,
      explanation: '旧解析保留',
      knowledgePoint: '',
      createdAt: 1000,
      expiresAt: 2000,
    });

    vi.mocked(ragExplainStream).mockRejectedValue(new Error('网络错误'));

    await getExplanation(mockQuestion);
    const cached = await db.aiExplanations.get('exp-old');
    expect(cached).toBeTruthy();
    expect(cached?.explanation).toBe('旧解析保留');
  });

  it('sweepExpiredExplanations：全库清除过期缓存，保留未过期，返回删除条数', async () => {
    const now = Date.now();
    await db.aiExplanations.bulkPut([
      {
        id: 'exp-expired-1', questionId: 'q-a', explanation: 'x', knowledgePoint: '',
        createdAt: 1, expiresAt: now - 1000,
      },
      {
        id: 'exp-expired-2', questionId: 'q-b', explanation: 'y', knowledgePoint: '',
        createdAt: 2, expiresAt: now - 1,
      },
      {
        id: 'exp-live', questionId: 'q-c', explanation: 'z', knowledgePoint: '',
        createdAt: 3, expiresAt: now + 3_600_000,
      },
    ]);

    expect(await sweepExpiredExplanations()).toBe(2);
    expect(await db.aiExplanations.get('exp-expired-1')).toBeUndefined();
    expect(await db.aiExplanations.get('exp-expired-2')).toBeUndefined();
    expect(await db.aiExplanations.get('exp-live')).toBeTruthy();

    // 重复清扫幂等：无过期项时返回 0
    expect(await sweepExpiredExplanations()).toBe(0);
  });
});
