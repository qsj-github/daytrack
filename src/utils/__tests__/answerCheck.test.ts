import { describe, it, expect } from 'vitest';
import {
  checkAnswer,
  isChoiceLike,
  isMultiChoice,
  normalizeAnswer,
  checkSingleChoice,
  checkMultiChoice,
} from '@/utils/answerCheck';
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

// ═══════════════════════════════════════════════
// normalizeAnswer / checkSingleChoice / checkMultiChoice 边界测试
// 判题函数是错题判定的核心，下游影响 PracticeRecord.isCorrect
// ═══════════════════════════════════════════════

describe('normalizeAnswer', () => {
  it('去除所有空白字符并转大写', () => {
    expect(normalizeAnswer(' a b c ')).toBe('ABC');
    expect(normalizeAnswer('A\tB\nC')).toBe('ABC');
  });

  it('空字符串保持空', () => {
    expect(normalizeAnswer('')).toBe('');
    expect(normalizeAnswer('   ')).toBe('');
  });

  it('保留中文和数字（仅转大写英文）', () => {
    expect(normalizeAnswer('选项A')).toBe('选项A');
    expect(normalizeAnswer('answer1')).toBe('ANSWER1');
  });
});

describe('checkSingleChoice', () => {
  it('大小写与空格不影响判对', () => {
    expect(checkSingleChoice(' a ', 'A')).toBe(true);
    expect(checkSingleChoice('a', 'A')).toBe(true);
    expect(checkSingleChoice('B', 'A')).toBe(false);
  });

  it('两端答案都为空时判对（边界）', () => {
    expect(checkSingleChoice('', '')).toBe(true);
  });
});

describe('checkMultiChoice', () => {
  it('顺序无关：A,B,C 与 C,B,A 等价', () => {
    expect(checkMultiChoice('C,B,A', 'A,B,C')).toBe(true);
    expect(checkMultiChoice('A,B,C', 'C,B,A')).toBe(true);
  });

  it('数量不同判错', () => {
    expect(checkMultiChoice('A,B', 'A,B,C')).toBe(false);
    expect(checkMultiChoice('A,B,C,D', 'A,B,C')).toBe(false);
  });

  it('完全不同的选项判错', () => {
    expect(checkMultiChoice('X,Y', 'A,B')).toBe(false);
  });

  it('重复选项被 Set 去重后数量不符判错', () => {
    // user: A,A,B → Set 去重为 {A,B}（size 2），correct {A,B,C}（size 3）
    expect(checkMultiChoice('A,A,B', 'A,B,C')).toBe(false);
  });

  it('重复选项去重后与正确答案一致判对', () => {
    // user: A,A,B,B → {A,B}，correct {A,B}
    expect(checkMultiChoice('A,A,B,B', 'A,B')).toBe(true);
  });

  it('空字符串选项被过滤', () => {
    // split + filter(Boolean) 会过滤掉空串
    expect(checkMultiChoice('A,,B', 'A,B')).toBe(true);
    expect(checkMultiChoice(',A,B,', 'A,B')).toBe(true);
  });

  it('两边都空判对（边界）', () => {
    expect(checkMultiChoice('', '')).toBe(true);
    expect(checkMultiChoice(',', '')).toBe(true);
  });

  it('带空格的选项经 normalize 处理', () => {
    expect(checkMultiChoice(' A , B ', 'A,B')).toBe(true);
  });
});

describe('isMultiChoice', () => {
  const baseQ: PracticeQuestion = {
    id: 'q1', type: 'choice', question: 'q', answer: 'A',
    source: 'exam', subject: '408', difficulty: 'easy',
  };

  it('type=multi-choice 直接判 true', () => {
    expect(isMultiChoice({ ...baseQ, type: 'multi-choice' })).toBe(true);
  });

  it('type=choice 但 answer 含逗号判 true（自动识别多选）', () => {
    expect(isMultiChoice({ ...baseQ, type: 'choice', answer: 'A,B,C' })).toBe(true);
  });

  it('type=choice 且 answer 单字符判 false', () => {
    expect(isMultiChoice({ ...baseQ, type: 'choice', answer: 'A' })).toBe(false);
  });
});
