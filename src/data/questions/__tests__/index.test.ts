import { describe, it, expect } from 'vitest';
import { enrichQuestion } from '@/data/questions';
import type { QuestionSource } from '@/types';

// 构造 raw 题目数据，部分字段用 as unknown as 绕过严格类型检查
type RawQuestion = Record<string, unknown>;

const baseRaw = (overrides: RawQuestion): RawQuestion => ({ ...overrides });

const callEnrich = (raw: RawQuestion, source: QuestionSource = 'exam', sourceLabel = '测试真题', year = 2024) =>
  enrichQuestion(raw, source, sourceLabel, year);

describe('enrichQuestion - maxScore', () => {
  it('essay 题从 raw.score 取 maxScore', () => {
    const raw = baseRaw({
      id: 'q1',
      type: 'essay',
      question: '请简述算法设计思想',
      answer: '算法的基本思想是…',
      subject: '408',
      difficulty: 'hard',
      score: 13,
    });
    const result = callEnrich(raw);
    expect(result.maxScore).toBe(13);
  });

  it('essay 题 raw 无 score 时 maxScore 默认 10', () => {
    const raw = baseRaw({
      id: 'q2',
      type: 'essay',
      question: '请简述…',
      answer: '答案是…',
      subject: '408',
      difficulty: 'hard',
    });
    const result = callEnrich(raw);
    expect(result.maxScore).toBe(10);
  });

  it('choice 题不补 maxScore', () => {
    const raw = baseRaw({
      id: 'q3',
      type: 'choice',
      question: '下列哪项正确？',
      options: ['A. 选项一', 'B. 选项二'],
      answer: 'A',
      subject: '408',
      difficulty: 'easy',
      score: 2, // 即使 raw 有 score，选择题也不补 maxScore
    });
    const result = callEnrich(raw);
    expect(result.maxScore).toBeUndefined();
  });

  it('translation 题补 maxScore', () => {
    const raw = baseRaw({
      id: 'q4',
      type: 'translation',
      question: 'Translate the following passage…',
      answer: '',
      subject: '英语二',
      difficulty: 'medium',
      score: 15,
    });
    const result = callEnrich(raw);
    expect(result.maxScore).toBe(15);
  });

  it('writing 题补 maxScore', () => {
    const raw = baseRaw({
      id: 'q5',
      type: 'writing',
      question: 'Write an essay about…',
      answer: '',
      subject: '英语二',
      difficulty: 'medium',
    });
    const result = callEnrich(raw);
    expect(result.maxScore).toBe(10);
  });

  it('short-answer 题补 maxScore', () => {
    const raw = baseRaw({
      id: 'q6',
      type: 'short-answer',
      question: '简答：什么是进程？',
      answer: '进程是…',
      subject: '408',
      difficulty: 'medium',
      score: 5,
    });
    const result = callEnrich(raw);
    expect(result.maxScore).toBe(5);
  });

  it('raw.score 为 0 时 maxScore 应为 0（不触发 ?? 默认值）', () => {
    const raw = baseRaw({
      id: 'q7',
      type: 'essay',
      question: '测试 0 分题',
      answer: '答案',
      subject: '408',
      difficulty: 'hard',
      score: 0,
    });
    const result = callEnrich(raw);
    expect(result.maxScore).toBe(0);
  });

  it('multi-choice 题不补 maxScore（不在简答题列表）', () => {
    const raw = baseRaw({
      id: 'q8',
      type: 'choice',
      question: '下列哪些是正确的？',
      options: ['A. 一', 'B. 二', 'C. 三', 'D. 四'],
      answer: 'ABC',
      subject: '408',
      difficulty: 'medium',
      score: 4,
    });
    const result = callEnrich(raw);
    // choice 答案 ABC 会被升级为 multi-choice，但仍不属于 SHORT_ANSWER_TYPES
    expect(result.type).toBe('multi-choice');
    expect(result.maxScore).toBeUndefined();
  });
});
