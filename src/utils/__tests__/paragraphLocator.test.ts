import { describe, it, expect } from 'vitest';
import { resolveParagraphIndex } from '../paragraphLocator';
import type { PracticeQuestion } from '@/types';

function mkQuestion(id: string, section?: string, paragraphIndex?: number): PracticeQuestion {
  return {
    id,
    type: 'choice',
    question: 'q',
    options: ['A. x', 'B. y'],
    answer: 'A',
    source: 'exam',
    subject: 'english',
    difficulty: 'medium',
    section,
    answerLocator: paragraphIndex != null ? { paragraphIndex } : undefined,
  };
}

describe('resolveParagraphIndex', () => {
  it('answerLocator 精确字段优先', () => {
    const q = mkQuestion('exam-english-2023-021', 'Text 1', 3);
    expect(resolveParagraphIndex(q, [], 6)).toBe(3);
  });

  it('answerLocator 越界时返回 null（降级不高亮）', () => {
    const q = mkQuestion('exam-english-2023-021', 'Text 1', 99);
    expect(resolveParagraphIndex(q, [], 6)).toBeNull();
  });

  it('无 section 时不插值，返回 null', () => {
    const q = mkQuestion('q1');
    expect(resolveParagraphIndex(q, [q], 6)).toBeNull();
  });

  it('段落数为 0 时返回 null', () => {
    const q = mkQuestion('exam-english-2023-021', 'Text 1');
    expect(resolveParagraphIndex(q, [q], 0)).toBeNull();
  });

  it('篇内线性插值：首题 → 第 0 段', () => {
    const group = [
      mkQuestion('exam-english-2023-021', 'Text 1'),
      mkQuestion('exam-english-2023-022', 'Text 1'),
      mkQuestion('exam-english-2023-023', 'Text 1'),
    ];
    expect(resolveParagraphIndex(group[0]!, group, 6)).toBe(0);
  });

  it('篇内线性插值：末题 → 末段', () => {
    const group = [
      mkQuestion('exam-english-2023-021', 'Text 1'),
      mkQuestion('exam-english-2023-022', 'Text 1'),
      mkQuestion('exam-english-2023-023', 'Text 1'),
    ];
    expect(resolveParagraphIndex(group[2]!, group, 6)).toBe(5);
  });

  it('篇内线性插值：中位题映射到中间段落', () => {
    const group = [
      mkQuestion('exam-english-2023-021', 'Text 1'),
      mkQuestion('exam-english-2023-022', 'Text 1'),
      mkQuestion('exam-english-2023-023', 'Text 1'),
    ];
    // (22-21)/(23-21) = 0.5 → round(0.5*5) = 3（四舍五入到 3，处于区间中部）
    expect(resolveParagraphIndex(group[1]!, group, 6)).toBe(3);
  });

  it('篇内仅 1 题时归第 0 段', () => {
    const q = mkQuestion('exam-english-2023-021', 'Text 1');
    expect(resolveParagraphIndex(q, [q], 4)).toBe(0);
  });

  it('只统计同 section 的题，不串篇', () => {
    const group = [
      mkQuestion('exam-english-2023-021', 'Text 1'),
      mkQuestion('exam-english-2023-022', 'Text 1'),
      mkQuestion('exam-english-2023-026', 'Text 2'),
    ];
    // Text1 组内仅 21/22 两题：22 为末题 → 末段
    expect(resolveParagraphIndex(group[1]!, group, 5)).toBe(4);
  });

  it('题号无法提取（非 exam 前缀）时返回 null', () => {
    const q = mkQuestion('q-abc', 'Text 1');
    expect(resolveParagraphIndex(q, [q], 5)).toBeNull();
  });
});
