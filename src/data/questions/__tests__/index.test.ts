import { describe, it, expect } from 'vitest';
import { enrichQuestion, smartPlaceImages } from '@/data/questions';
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

describe('smartPlaceImages', () => {
  it('图片数多于引用点时不重复渲染已放置图片', () => {
    // 题干只有 1 个 "如下图所示" 引用，但有 2 张图片
    const text = '某网络拓扑如下图所示，请回答问题。\nA. 选项一\nB. 选项二';
    const images = ['/data/img_a.png', '/data/img_b.png'];
    const result = smartPlaceImages(text, images);

    // 两张图片都应被插入，且都不重复
    const countA = (result.match(/img_a\.png/g) || []).length;
    const countB = (result.match(/img_b\.png/g) || []).length;
    expect(countA).toBe(1); // 未放置图片应出现一次（在 remaining 区）
    expect(countB).toBe(1); // 已放置图片应只出现一次（在引用点）
  });

  it('图片数等于引用点时全部放置在引用点', () => {
    const text = '图一如下图所示，图二如下图所示。\nA. 选项一';
    const images = ['/data/img_a.png', '/data/img_b.png'];
    const result = smartPlaceImages(text, images);

    expect((result.match(/img_a\.png/g) || []).length).toBe(1);
    expect((result.match(/img_b\.png/g) || []).length).toBe(1);
  });

  it('无引用点时所有图片放入 remaining 区', () => {
    const text = '这是一道没有图片引用的题目。\nA. 选项一';
    const images = ['/data/img_a.png', '/data/img_b.png'];
    const result = smartPlaceImages(text, images);

    expect((result.match(/img_a\.png/g) || []).length).toBe(1);
    expect((result.match(/img_b\.png/g) || []).length).toBe(1);
  });

  it('已有 img 标签时不插入', () => {
    const text = '题目文本\n<img src="/data/exist.png" />\nA. 选项一';
    const images = ['/data/img_a.png'];
    const result = smartPlaceImages(text, images);
    expect(result).toBe(text); // 原样返回
  });
});

describe('enrichQuestion - 题干内嵌选项提取与截断', () => {
  it('choice 题无 options 时从题干提取选项，且题干截去整个选项块', () => {
    // 旧逻辑按最后一个选项的规范化前缀反查原文，截断点在 D 选项处，
    // A/B/C 选项文本会残留在题干中；新逻辑截去整个选项块
    const raw = baseRaw({
      id: 'q-opt-1',
      type: 'choice',
      question: '设栈S初始为空，元素a、b、c、d依次入栈，若出栈序列以d开头，则可能的出栈序列共有多少种？ A. 6种 B. 5种 C. 4种 D. 3种',
      answer: 'A',
      subject: '408',
    });
    const result = callEnrich(raw);
    expect(result.options).toHaveLength(4);
    expect(result.options?.[0]).toMatch(/^A\./);
    expect(result.question).not.toContain('A. 6种');
    expect(result.question).not.toContain('D. 3种');
    expect(result.question).toContain('出栈序列共有多少种');
  });

  it('选项标记与内容间有换行时（规范化文本反查失败）也能截去选项块', () => {
    // "A.\nab" 规范化为 "A. ab"，旧逻辑用 "D. d" 反查原文失败（-1）→ 完全不截断；
    // 新逻辑直接使用提取时的块起点，不受原文噪声影响
    const raw = baseRaw({
      id: 'q-opt-2',
      type: 'choice',
      question: '对空栈S依次入栈a、b、c、d后连续出栈两个元素并立即入队，则出队序列为？\nA.\nab\nB.\nbc\nC.\ncd\nD.\nda',
      answer: 'A',
      subject: '408',
    });
    const result = callEnrich(raw);
    expect(result.options).toHaveLength(4);
    expect(result.question).not.toContain('A.');
    expect(result.question).not.toContain('D.');
    expect(result.question).toContain('出队序列为');
  });
});
