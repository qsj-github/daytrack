import { describe, expect, it } from 'vitest';
import { toSyncPayload } from '../syncPayload';
import type { ErrorGeneTag, PracticeRecord } from '@/types';

const base: PracticeRecord = {
  id: 'rec-42',
  questionId: 'q-100',
  userId: 'u1',
  userAnswer: 'AC',
  correctAnswer: 'AB',
  isCorrect: false,
  subject: 'wangdao-os',
  chapter: '第1章',
  source: 'exam',
  answeredAt: 1725000000000,
  reviewedCount: 2,
};

describe('toSyncPayload 线格式', () => {
  it('固定字段 snake_case 映射,client_id 为本地记录 id', () => {
    const p = toSyncPayload(base);
    expect(p.client_id).toBe('rec-42');
    expect(p.question_id).toBe('q-100');
    expect(p.subject).toBe('wangdao-os');
    expect(p.is_correct).toBe(false);
    expect(p.answered_at).toBe(1725000000000);
  });

  it('固定字段之外的业务字段原样收进 data', () => {
    const p = toSyncPayload(base);
    const data = p.data as Record<string, unknown>;
    expect(data).toEqual(
      expect.objectContaining({
        userId: 'u1',
        userAnswer: 'AC',
        correctAnswer: 'AB',
        source: 'exam',
        reviewedCount: 2,
        chapter: '第1章',
      }),
    );
    // 固定字段不得重复出现在 data(服务端 PracticeRecordSync 只认顶层 snake_case)
    expect(data.id).toBeUndefined();
    expect(data.questionId).toBeUndefined();
    expect(data.subject).toBeUndefined();
    expect(data.isCorrect).toBeUndefined();
    expect(data.answeredAt).toBeUndefined();
  });

  it('subject 为空串时兜底 unknown(后端 min_length=1)', () => {
    const p = toSyncPayload({ ...base, subject: '' });
    expect(p.subject).toBe('unknown');
  });

  it('携带 genes 时写入 data.errorGenes（仅跨端重建必要字段）', () => {
    const genes: ErrorGeneTag[] = [{
      id: 'rec-42-gene-0',
      recordId: 'rec-42',
      category: 'concept-forgotten',
      knowledgePoint: '二叉树遍历',
      reason: '混淆遍历顺序',
      confidence: 0.8,
      suggestion: '对比练习',
      createdAt: 1700000000000,
    }];
    const p = toSyncPayload(base, genes);
    expect((p.data as Record<string, unknown>).errorGenes).toEqual([{
      id: 'rec-42-gene-0',
      category: 'concept-forgotten',
      knowledgePoint: '二叉树遍历',
      reason: '混淆遍历顺序',
      confidence: 0.8,
      suggestion: '对比练习',
      createdAt: 1700000000000,
    }]);
  });

  it('genes 为空数组或未传时不产生 errorGenes 键', () => {
    expect((toSyncPayload(base, []).data as Record<string, unknown>).errorGenes).toBeUndefined();
    expect((toSyncPayload(base).data as Record<string, unknown>).errorGenes).toBeUndefined();
  });
});
