import { describe, it, expect } from 'vitest';
import { inferChoiceQuality, inferEssayQuality, inferQuality } from '../reviewInference';

describe('inferChoiceQuality', () => {
  it('答错返回1', () => {
    expect(inferChoiceQuality({ isCorrect: false, elapsedMs: 5000, viewedExplanation: false })).toBe(1);
  });

  it('答对 <10s 返回5', () => {
    expect(inferChoiceQuality({ isCorrect: true, elapsedMs: 3000, viewedExplanation: false })).toBe(5);
  });

  it('答对 10-60s 返回3', () => {
    expect(inferChoiceQuality({ isCorrect: true, elapsedMs: 30000, viewedExplanation: false })).toBe(3);
  });

  it('答对 >60s 返回2', () => {
    expect(inferChoiceQuality({ isCorrect: true, elapsedMs: 90000, viewedExplanation: false })).toBe(2);
  });

  it('边界: 10s 返回3', () => {
    expect(inferChoiceQuality({ isCorrect: true, elapsedMs: 10000, viewedExplanation: false })).toBe(3);
  });

  it('边界: 60s 返回3', () => {
    expect(inferChoiceQuality({ isCorrect: true, elapsedMs: 60000, viewedExplanation: false })).toBe(3);
  });
});

describe('inferEssayQuality', () => {
  it('没看答案返回1', () => {
    expect(inferEssayQuality({ isCorrect: false, elapsedMs: 5000, viewedExplanation: false })).toBe(1);
  });

  it('看了答案返回2', () => {
    expect(inferEssayQuality({ isCorrect: false, elapsedMs: 5000, viewedExplanation: true })).toBe(2);
  });
});

describe('inferQuality', () => {
  it('选择题走 choice 路径', () => {
    expect(inferQuality('single-choice', { isCorrect: true, elapsedMs: 3000, viewedExplanation: false })).toBe(5);
  });

  it('简答题走 essay 路径', () => {
    expect(inferQuality('short-answer', { isCorrect: false, elapsedMs: 5000, viewedExplanation: true })).toBe(2);
  });
});
