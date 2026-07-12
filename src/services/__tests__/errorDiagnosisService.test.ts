import { describe, it, expect } from 'vitest';
import { classifyErrorGene, type DiagnosisContext } from '../errorDiagnosisService';
import type { PracticeQuestion, PracticeRecord } from '@/types';

function makeRecord(overrides: Partial<PracticeRecord> = {}): PracticeRecord {
  return {
    id: 'test-record',
    questionId: 'q1',
    userId: 'u1',
    userAnswer: 'B',
    correctAnswer: 'A',
    isCorrect: false,
    subject: '数据结构',
    answeredAt: Date.now(),
    reviewedCount: 0,
    source: 'textbook',
    responseTimeMs: 30_000,
    optionChangeCount: 0,
    firstOption: 'B',
    ...overrides,
  };
}

function makeQuestion(overrides: Partial<PracticeQuestion> = {}): PracticeQuestion {
  return {
    id: 'q1',
    subject: '数据结构',
    chapter: '链表',
    nodeId: 'ds-linkedlist',
    type: 'choice',
    difficulty: 'medium',
    question: '测试题',
    options: ['A. 正确答案', 'B. 错误选项', 'C. 干扰项', 'D. 干扰项'],
    answer: 'A',
    explanation: '解析',
    source: 'textbook',
    ...overrides,
  };
}

describe('classifyErrorGene 错误模式规则引擎', () => {

  describe('冷启动保护', () => {
    it('历史记录不足COLD_START_MIN_HISTORY时，不判定遗忘/历史稳定类错因', () => {
      const record = makeRecord({
        responseTimeMs: 10_000,
        optionChangeCount: 0,
      });
      const ctx: DiagnosisContext = {
        record,
        question: makeQuestion(),
        historyRecords: [],
        isExamMode: false,
        examDday: Infinity,
      };
      const result = classifyErrorGene(ctx);
      expect(['careless', 'method', 'application-failure', 'logic-gap']).toContain(result.category);
      expect(result.category).not.toBe('concept-forgotten');
      expect(result.category).not.toBe('concept-misunderstood');
    });
  });

  describe('careless 粗心判定', () => {
    it('答题快(<15s)且无修改且历史正确率高(>70%)→判定为粗心', () => {
      const record = makeRecord({
        responseTimeMs: 8_000,
        optionChangeCount: 0,
        lastReviewedAt: Date.now() - 1 * 86400000,
      });
      const history: PracticeRecord[] = Array.from({ length: 10 }, (_, i) =>
        makeRecord({ id: `h${i}`, isCorrect: i < 8, responseTimeMs: 30_000, lastReviewedAt: Date.now() - 1 * 86400000 })
      );
      const ctx: DiagnosisContext = {
        record,
        question: makeQuestion(),
        historyRecords: history,
        isExamMode: false,
        examDday: Infinity,
      };
      const result = classifyErrorGene(ctx);
      expect(result.category).toBe('careless');
      expect(result.confidence).toBeGreaterThan(0.7);
      expect(result.needsLLM).toBe(false);
    });

    it('答题快但历史正确率低→不判定为粗心', () => {
      const record = makeRecord({ responseTimeMs: 8_000, optionChangeCount: 0, lastReviewedAt: Date.now() - 1 * 86400000 });
      const history: PracticeRecord[] = Array.from({ length: 10 }, (_, i) =>
        makeRecord({ id: `h${i}`, isCorrect: i < 3 })
      );
      const ctx: DiagnosisContext = {
        record,
        question: makeQuestion(),
        historyRecords: history,
        isExamMode: false,
        examDday: Infinity,
      };
      const result = classifyErrorGene(ctx);
      expect(result.category).not.toBe('careless');
    });
  });

  describe('misreading 审题不清判定', () => {
    it('修改答案次数≥2次→判定为审题不清', () => {
      const record = makeRecord({
        responseTimeMs: 45_000,
        optionChangeCount: 3,
        firstOption: 'C',
      });
      const ctx: DiagnosisContext = {
        record,
        question: makeQuestion(),
        historyRecords: Array.from({ length: 5 }, (_, i) => makeRecord({ id: `h${i}`, isCorrect: i < 3 })),
        isExamMode: false,
        examDday: Infinity,
      };
      const result = classifyErrorGene(ctx);
      expect(result.category).toBe('misreading');
      expect(result.needsLLM).toBe(false);
    });
  });

  describe('concept-forgotten 概念遗忘判定', () => {
    it('答题快(<20s)直接选+上次复习>3天→判定为遗忘', () => {
      const fiveDaysAgo = Date.now() - 5 * 24 * 60 * 60 * 1000;
      const record = makeRecord({
        responseTimeMs: 12_000,
        optionChangeCount: 0,
        lastReviewedAt: fiveDaysAgo,
      });
      const history: PracticeRecord[] = Array.from({ length: 5 }, (_, i) =>
        makeRecord({ id: `h${i}`, isCorrect: i < 4 })
      );
      const ctx: DiagnosisContext = {
        record,
        question: makeQuestion(),
        historyRecords: history,
        isExamMode: false,
        examDday: Infinity,
      };
      const result = classifyErrorGene(ctx);
      expect(result.category).toBe('concept-forgotten');
      expect(result.needsLLM).toBe(false);
    });
  });

  describe('concept-misunderstood 概念误解判定', () => {
    it('同知识点连续错≥2次→判定为概念误解', () => {
      const record = makeRecord({
        responseTimeMs: 50_000,
        optionChangeCount: 1,
        nodeId: 'ds-linkedlist',
      });
      const history: PracticeRecord[] = [
        makeRecord({ id: 'h1', isCorrect: false, nodeId: 'ds-linkedlist', responseTimeMs: 40_000 }),
        makeRecord({ id: 'h2', isCorrect: false, nodeId: 'ds-linkedlist', responseTimeMs: 45_000 }),
        makeRecord({ id: 'h3', isCorrect: true, nodeId: 'ds-other' }),
      ];
      const ctx: DiagnosisContext = {
        record,
        question: makeQuestion({ nodeId: 'ds-linkedlist' }),
        historyRecords: history,
        isExamMode: false,
        examDday: Infinity,
      };
      const result = classifyErrorGene(ctx);
      expect(result.category).toBe('concept-misunderstood');
      expect(result.confidence).toBeGreaterThan(0.7);
    });
  });

  describe('time-pressure 时间压力判定', () => {
    it('考试模式+耗时<平均50%+临近交卷→判定为时间压力', () => {
      const record = makeRecord({
        responseTimeMs: 15_000,
        optionChangeCount: 0,
        lastReviewedAt: Date.now() - 1 * 86400000,
      });
      const avgTime = 40_000;
      const ctx: DiagnosisContext = {
        record,
        question: makeQuestion(),
        historyRecords: Array.from({ length: 5 }, (_, i) => makeRecord({ id: `h${i}`, isCorrect: i < 3 })),
        isExamMode: true,
        examDday: 0,
        avgTimePerQuestion: avgTime,
      };
      const result = classifyErrorGene(ctx);
      expect(result.category).toBe('time-pressure');
    });
  });

  describe('logic-gap 需要LLM兜底', () => {
    it('规则无法高置信度匹配时返回needsLLM=true', () => {
      const record = makeRecord({
        responseTimeMs: 35_000,
        optionChangeCount: 1,
        nodeId: 'ds-tree',
      });
      const history: PracticeRecord[] = Array.from({ length: 5 }, (_, i) =>
        makeRecord({ id: `h${i}`, isCorrect: i < 3, nodeId: 'ds-other', answeredAt: Date.now() - i * 86400000 })
      );
      const ctx: DiagnosisContext = {
        record,
        question: makeQuestion({ nodeId: 'ds-tree' }),
        historyRecords: history,
        isExamMode: false,
        examDday: Infinity,
      };
      const result = classifyErrorGene(ctx);
      expect(result.needsLLM || result.confidence < 0.6).toBe(true);
    });
  });

  describe('置信度约束', () => {
    it('所有诊断结果confidence必须在[0,1]区间', () => {
      const scenarios = [
        { respTime: 8_000, changes: 0, histCorrect: 8 },
        { respTime: 45_000, changes: 3, histCorrect: 5 },
        { respTime: 12_000, changes: 0, histCorrect: 4, lastReview: 5 },
        { respTime: 50_000, changes: 1, histCorrect: 2 },
      ];
      for (const s of scenarios) {
        const record = makeRecord({
          responseTimeMs: s.respTime,
          optionChangeCount: s.changes,
          lastReviewedAt: s.lastReview ? Date.now() - s.lastReview * 86400000 : undefined,
        });
        const history = Array.from({ length: 10 }, (_, i) =>
          makeRecord({ id: `h${i}`, isCorrect: i < s.histCorrect })
        );
        const result = classifyErrorGene({
          record,
          question: makeQuestion(),
          historyRecords: history,
          isExamMode: false,
          examDday: Infinity,
        });
        expect(result.confidence).toBeGreaterThanOrEqual(0);
        expect(result.confidence).toBeLessThanOrEqual(1);
      }
    });
  });
});
