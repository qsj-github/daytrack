import { describe, it, expect } from 'vitest';
import {
  checkAnswer,
  isChoiceLike,
  isMultiChoice,
  normalizeAnswer,
  checkSingleChoice,
  checkMultiChoice,
  checkFillBlank,
  normalizeFillBlankAnswer,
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

// ═══════════════════════════════════════════════
// 填空题智能判分
// ═══════════════════════════════════════════════

describe('normalizeFillBlankAnswer', () => {
  it('去除 LaTeX 公式分隔符 $', () => {
    expect(normalizeFillBlankAnswer('$4e^2$')).toBe('4e^2');
    expect(normalizeFillBlankAnswer('$$4e^2$$')).toBe('4e^2');
  });

  it('统一空白字符（去空格/Tab/换行）', () => {
    expect(normalizeFillBlankAnswer(' 4 e ^ 2 ')).toBe('4e^2');
    expect(normalizeFillBlankAnswer('O(n\\log n)')).toBe('o(nlogn)');
  });

  it('英文统一为小写', () => {
    expect(normalizeFillBlankAnswer('O(NLogN)')).toBe('o(nlogn)');
  });

  it('归一化 LaTeX 常见命令：\\mathrm{e} → e，\\, → 空', () => {
    expect(normalizeFillBlankAnswer('$4\\mathrm{e}^2$')).toBe('4e^2');
    expect(normalizeFillBlankAnswer('$a\\,b$')).toBe('ab');
  });

  it('\\geq / \\leq / \\geq 序列不被 \\ge / \\le 前缀误替换', () => {
    expect(normalizeFillBlankAnswer('$a \\geq b$')).toBe('a>=b');
    expect(normalizeFillBlankAnswer('$a \\leq b$')).toBe('a<=b');
    expect(normalizeFillBlankAnswer('$a \\ge b$')).toBe('a>=b');
    expect(normalizeFillBlankAnswer('$a \\le b$')).toBe('a<=b');
    expect(normalizeFillBlankAnswer('$a \\neq b$')).toBe('a!=b');
  });

  it('纯数字答案保留为字符串', () => {
    expect(normalizeFillBlankAnswer('42')).toBe('42');
    expect(normalizeFillBlankAnswer('3.14')).toBe('3.14');
  });
});

describe('checkFillBlank', () => {
  it('精确文本匹配（归一化后）', () => {
    expect(checkFillBlank('O(nlogn)', 'O(nlogn)')).toBe(true);
    expect(checkFillBlank('栈', '栈')).toBe(true);
    expect(checkFillBlank('队列', '栈')).toBe(false);
  });

  it('空格、大小写、LaTeX分隔符不影响判对', () => {
    expect(checkFillBlank('4e^2', '$4\\mathrm{e}^2$')).toBe(true);
    expect(checkFillBlank('  O(N)  ', 'O(n)')).toBe(true);
    expect(checkFillBlank('$O(n)$', 'O(n)')).toBe(true);
  });

  it('支持多答案用 | 分隔（任一匹配即判对）', () => {
    expect(checkFillBlank('快速排序', '快速排序|快排')).toBe(true);
    expect(checkFillBlank('快排', '快速排序|快排')).toBe(true);
    expect(checkFillBlank('冒泡', '快速排序|快排')).toBe(false);
  });

  it('纯数字答案允许 ±1% 容差', () => {
    expect(checkFillBlank('3.14', '3.14159')).toBe(true);
    expect(checkFillBlank('3.1416', '3.14159')).toBe(true);
    expect(checkFillBlank('3.0', '3.14159')).toBe(false);
    expect(checkFillBlank('42', '42')).toBe(true);
  });

  it('中文答案精确匹配但忽略首尾空白', () => {
    expect(checkFillBlank(' 队列 ', '队列')).toBe(true);
    expect(checkFillBlank('栈', '队列')).toBe(false);
  });

  it('答案为空时判错', () => {
    expect(checkFillBlank('', '栈')).toBe(false);
    expect(checkFillBlank('  ', '栈')).toBe(false);
  });
});

describe('checkAnswer - 填空题路由', () => {
  const fillBlankQ: PracticeQuestion = {
    id: 'q-fill', type: 'fill-blank', question: '填空',
    answer: 'O(nlogn)', source: 'exam', subject: '408', difficulty: 'medium',
  };

  it('fill-blank 题使用智能判分而非简单字符串比较', () => {
    expect(checkAnswer('$O(n\\log n)$', fillBlankQ)).toBe(true);
    expect(checkAnswer('O(NlogN)', fillBlankQ)).toBe(true);
    expect(checkAnswer('O(n^2)', fillBlankQ)).toBe(false);
  });
});
