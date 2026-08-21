import { describe, it, expect, vi } from 'vitest';
import { selectStaticQuestions } from '../mockExamService';
import type { PracticeQuestion } from '@/types';

// mock 题库数据源，避免加载真实试卷 JSON
vi.mock('@/data/questions', () => ({
  getTextbookQuestions: vi.fn(() => []),
}));

function makeQuestion(id: string): PracticeQuestion {
  return {
    id,
    type: 'choice',
    question: `题干 ${id}`,
    options: ['选项A', '选项B', '选项C', '选项D'],
    answer: 'A',
    source: 'textbook',
    subject: '408',
    difficulty: 'medium',
  };
}

function makePool(n: number): PracticeQuestion[] {
  return Array.from({ length: n }, (_, i) => makeQuestion(`q${i + 1}`));
}

describe('selectStaticQuestions 新题数量控制（bug fix）', () => {
  // 修复前：循环条件 selectedIds.size >= selected.length + newCount 中
  // 二者之差恒等于初始 excludeIds.size（循环不变量），static 模式下条件恒为 false，
  // 导致所有未做过的题在阶段2全部选入、总数超过 count，且错题重练（阶段3）
  // 因 selected.length >= count 直接 break——错题永远选不到。
  it('static 模式（excludeIds 为空）：总数不超过 count，错题不被新题淹没', () => {
    const pool = makePool(10); // q1..q10
    const attemptedIds = new Set<string>(['q1']); // q1 做过
    const wrongIds = new Set<string>(['q1']);     // q1 做错过

    const selected = selectStaticQuestions(
      pool,
      5,          // count
      0,          // weaknessRatio（跳过薄弱章节选题）
      0.2,        // newQuestionRatio → newCount = floor(5*0.2) = 1
      [],         // chapterWeakness
      attemptedIds,
      wrongIds,
      new Set<string>(), // excludeIds（static 模式为空）
    );

    // 修复前：阶段2 全选 9 道新题（q2..q10），返回 9 道、不含错题 q1
    expect(selected).toHaveLength(5);
    expect(selected.some(q => q.id === 'q1')).toBe(true);
  });

  it('mixed 模式（excludeIds 非空）：阶段2 新题不再恒为 0，试卷正常凑满', () => {
    const pool = makePool(10);
    const attemptedIds = new Set<string>(['q1']);
    const wrongIds = new Set<string>(['q1']);
    // 修复前条件恒为 excludeIds.size(6) >= newCount(5) → true，阶段2 一道新题都不选
    const excludeIds = new Set(['ai1', 'ai2', 'ai3', 'ai4', 'ai5', 'ai6']);

    const selected = selectStaticQuestions(
      pool,
      10,
      0,
      0.5,        // newCount = floor(10*0.5) = 5
      [],
      attemptedIds,
      wrongIds,
      excludeIds,
    );

    // 试卷凑满 count 且包含错题与新题（新题经由阶段2或补足进入）
    expect(selected).toHaveLength(10);
    expect(selected.some(q => q.id === 'q1')).toBe(true);
    expect(selected.some(q => !attemptedIds.has(q.id))).toBe(true);
  });

  it('新题不足 newCount 时全选可用新题，不崩溃', () => {
    const pool = makePool(3); // q1 未做，q2/q3 做过
    const attemptedIds = new Set(['q2', 'q3']);
    const wrongIds = new Set(['q2']);

    const selected = selectStaticQuestions(
      pool,
      3,
      0,
      0.9,        // newCount = floor(3*0.9) = 2，但可用新题只有 q1
      [],
      attemptedIds,
      wrongIds,
      new Set<string>(),
    );

    const newSelected = selected.filter(q => !attemptedIds.has(q.id));
    expect(newSelected).toHaveLength(1);
    expect(selected.some(q => q.id === 'q2')).toBe(true); // 错题补入
  });
});
