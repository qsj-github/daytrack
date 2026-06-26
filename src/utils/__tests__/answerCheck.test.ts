import { describe, it, expect } from 'vitest';
import { checkAnswer, isChoiceLike } from '@/utils/answerCheck';
import type { PracticeQuestion } from '@/types';

describe('checkAnswer - 简答题分支', () => {
  const essayQuestion: PracticeQuestion = {
    id: 'q1',
    type: 'essay',
    question: '请说明',
    answer: '参考答案',
    source: 'exam',
    subject: '408',
    difficulty: 'medium',
  };

  it('essay 题永远返回 false（等 AI 评分覆盖 isCorrect）', () => {
    expect(checkAnswer('任何答案', essayQuestion)).toBe(false);
  });

  it('translation 题永远返回 false', () => {
    const q: PracticeQuestion = { ...essayQuestion, type: 'translation', answer: '' };
    expect(checkAnswer('用户翻译', q)).toBe(false);
  });

  it('choice 题仍走字符串比较', () => {
    const q: PracticeQuestion = { ...essayQuestion, type: 'choice', answer: 'A' };
    expect(checkAnswer('A', q)).toBe(true);
    expect(checkAnswer('B', q)).toBe(false);
  });

  it('isChoiceLike 正确识别选择题类型', () => {
    expect(isChoiceLike({ ...essayQuestion, type: 'choice' })).toBe(true);
    expect(isChoiceLike({ ...essayQuestion, type: 'multi-choice' })).toBe(true);
    expect(isChoiceLike({ ...essayQuestion, type: 'judgment' })).toBe(true);
    expect(isChoiceLike({ ...essayQuestion, type: 'fill-blank' })).toBe(true);
    expect(isChoiceLike({ ...essayQuestion, type: 'match' })).toBe(true);
    expect(isChoiceLike(essayQuestion)).toBe(false);
    expect(isChoiceLike({ ...essayQuestion, type: 'translation' })).toBe(false);
    expect(isChoiceLike({ ...essayQuestion, type: 'writing' })).toBe(false);
    expect(isChoiceLike({ ...essayQuestion, type: 'short-answer' })).toBe(false);
  });
});
