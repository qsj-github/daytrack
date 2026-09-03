import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateRealExamPaper } from '../mockExamService';
import { getPaperMeta } from '@/data/questions/examPaperMeta';
import type { PracticeQuestion } from '@/types';

// vi.hoisted 保证 mock 工厂引用已初始化的 vi.fn，避免 "Cannot access before initialization"
const { loadExamQuestionsById } = vi.hoisted(() => ({ loadExamQuestionsById: vi.fn() }));

vi.mock('@/data/questions', () => ({
  loadExamQuestionsById,
  getTextbookQuestions: vi.fn(() => []),
}));

function makeQuestion(id: string, type: PracticeQuestion['type']): PracticeQuestion {
  const base: PracticeQuestion = {
    id,
    type,
    question: `题干 ${id}`,
    answer: 'A',
    source: 'exam',
    subject: '408计算机统考',
    difficulty: 'medium',
  };
  // 选择题需要 options；非选择题保持无 options
  return type === 'choice'
    ? { ...base, options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'], answer: 'B' }
    : type === 'multi-choice'
      ? { ...base, options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'], answer: 'A,B' }
      : base;
}

const meta2022 = getPaperMeta(2022)!;

describe('generateRealExamPaper 整卷组卷', () => {
  beforeEach(() => {
    loadExamQuestionsById.mockReset();
  });

  it('仅保留 choice/essay 题（过滤 short-answer/reading-comp 等主观畸形类型）', async () => {
    loadExamQuestionsById.mockResolvedValue([
      makeQuestion('exam-408-2022-041', 'essay'),
      makeQuestion('exam-408-2022-003', 'choice'),
      makeQuestion('exam-408-2022-015', 'short-answer'),   // 应被过滤
      makeQuestion('exam-408-2022-030', 'reading-comp'),   // 应被过滤
      makeQuestion('exam-408-2022-047', 'essay'),
      makeQuestion('exam-408-2022-001', 'choice'),
    ]);

    const paper = await generateRealExamPaper(2022);
    const ids = paper.map(q => q.id);
    expect(ids).not.toContain('exam-408-2022-015');
    expect(ids).not.toContain('exam-408-2022-030');
  });

  it('按真实题号升序还原卷面顺序（乱序输入 → 有序输出）', async () => {
    loadExamQuestionsById.mockResolvedValue([
      makeQuestion('exam-408-2022-047', 'essay'),
      makeQuestion('exam-408-2022-003', 'choice'),
      makeQuestion('exam-408-2022-041', 'essay'),
      makeQuestion('exam-408-2022-001', 'choice'),
      makeQuestion('exam-408-2022-040', 'choice'),
      makeQuestion('exam-408-2022-020', 'choice'),
    ]);

    const paper = await generateRealExamPaper(2022);
    const nos = paper.map(q => parseInt(q.id.split('-').pop()!, 10));
    expect(nos).toEqual(nos.slice().sort((a, b) => a - b));
    expect(nos[0]).toBe(1);
    expect(nos[nos.length - 1]).toBe(47);
  });

  it('以元数据 examId 调用 loader', async () => {
    loadExamQuestionsById.mockResolvedValue([]);
    expect(async () => generateRealExamPaper(2022)).rejects.toThrow('真题数据加载失败');
    expect(loadExamQuestionsById).toHaveBeenCalledWith(meta2022.examId);
    expect(loadExamQuestionsById).toHaveBeenCalledWith('exam-408-2022');
  });

  it('未收录年份抛出明确错误', async () => {
    loadExamQuestionsById.mockResolvedValue([]);
    await expect(generateRealExamPaper(1999)).rejects.toThrow('暂不支持 1999 年真题整卷模考');
    // 未收录年份不触发 loader
    expect(loadExamQuestionsById).not.toHaveBeenCalled();
  });

  it('保留 fill-blank/judgment/match（isChoiceLike 判定为客观题）', async () => {
    loadExamQuestionsById.mockResolvedValue([
      makeQuestion('exam-408-2022-002', 'choice'),
      makeQuestion('exam-408-2022-033', 'essay'),
      makeQuestion('exam-408-2022-010', 'judgment'),
      makeQuestion('exam-408-2022-025', 'fill-blank'),
      makeQuestion('exam-408-2022-040', 'match'),
    ]);
    const paper = await generateRealExamPaper(2022);
    // 这些 isChoiceLike 客观题都被保留（真题本身以 choice 为主，此处验证防御性保留）
    expect(paper).toHaveLength(5);
  });

  it('meta 为空返回（理论不可达，但 loader 空时兜底报错而非静默空卷）', async () => {
    loadExamQuestionsById.mockResolvedValue([]);
    await expect(generateRealExamPaper(2022)).rejects.toThrow();
  });
});