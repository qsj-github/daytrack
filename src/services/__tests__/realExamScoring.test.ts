import { describe, it, expect, vi } from 'vitest';
import {
  buildRealExamResult, applySelfScore, recalcScores, getSubjectAreaBreakdown,
  getRealExamMaxScore, generateRealExamPaper, findUngradedEssays, ESSAY_PASS_THRESHOLD,
} from '../mockExamService';
import { getPaperMeta } from '@/data/questions/examPaperMeta';
import type { PracticeQuestion } from '@/types';

// mock 题库数据源，避免加载真实试卷 JSON 与 Dexie
vi.mock('@/data/questions', () => ({
  getTextbookQuestions: vi.fn(() => []),
  loadExamQuestionsById: vi.fn(async () => []),
}));

function makeQuestion(overrides: Partial<PracticeQuestion>): PracticeQuestion {
  return {
    id: 'q-1',
    type: 'choice',
    question: '题干',
    options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'],
    answer: 'B',
    source: 'exam',
    subject: '408计算机统考',
    difficulty: 'medium',
    ...overrides,
  };
}

/** 构造一份迷你整卷：3 单选 + 2 大题（2022 元数据，41=13 分 ds、43=15 分 co） */
function miniPaper() {
  const meta = getPaperMeta(2022)!;
  const questions = [
    makeQuestion({ id: 'exam-2022-001', answer: 'B' }),           // 1 单选 ds（边界）
    makeQuestion({ id: 'exam-2022-002', answer: 'C' }),
    makeQuestion({ id: 'exam-2022-003', answer: 'A' }),
    makeQuestion({ id: 'exam-2022-041', type: 'essay', options: undefined, answer: '参考答案41' }),
    makeQuestion({ id: 'exam-2022-043', type: 'essay', options: undefined, answer: '参考答案43' }),
  ];
  return { meta, questions };
}

describe('buildRealExamResult 交卷骨架', () => {
  it('单选自动判分：答对 2 分，答错/未答 0 分', () => {
    const { meta, questions } = miniPaper();
    const result = buildRealExamResult({
      id: 'r1', userId: 'u1', questions,
      answers: { 'exam-2022-001': 'B', 'exam-2022-002': 'A', 'exam-2022-003': '' },
      meta, startedAt: 1000, finishedAt: 61000,
    });

    expect(result.objectiveScore).toBe(2);           // 仅第 1 题答对
    expect(result.totalScore).toBe(2);
    expect(result.subjectiveScore).toBe(0);
    expect(result.fullScore).toBe(150);
    expect(result.selfGradingComplete).toBe(false);
    expect(result.duration).toBe(60000);

    const choice1 = result.details.find(d => d.questionNo === 1)!;
    expect(choice1.isCorrect).toBe(true);
    expect(choice1.score).toBe(2);
    expect(choice1.correctAnswer).toBe('B');
    const choice3 = result.details.find(d => d.questionNo === 3)!;
    expect(choice3.isCorrect).toBe(false);           // 未作答
    expect(choice3.userAnswer).toBe('');
  });

  it('大题待自评：score=0、selfScore 未定义、分值取元数据', () => {
    const { meta, questions } = miniPaper();
    const result = buildRealExamResult({
      id: 'r1', userId: 'u1', questions,
      answers: {},
      meta, startedAt: 0, finishedAt: 1,
    });
    const essay41 = result.details.find(d => d.questionNo === 41)!;
    expect(essay41.type).toBe('essay');
    expect(essay41.isCorrect).toBeNull();
    expect(essay41.maxScore).toBe(13);
    expect(essay41.subjectArea).toBe('ds');
    const essay43 = result.details.find(d => d.questionNo === 43)!;
    expect(essay43.maxScore).toBe(15);
    expect(essay43.subjectArea).toBe('co');
  });

  it('2020 年卷面满分 148', () => {
    const meta = getPaperMeta(2020)!;
    const result = buildRealExamResult({
      id: 'r1', userId: 'u1', questions: [],
      answers: {}, meta, startedAt: 0, finishedAt: 1,
    });
    expect(result.fullScore).toBe(148);
    expect(result.year).toBe(2020);
  });
});

describe('applySelfScore 自评回填', () => {
  it('得分率 ≥ 60% 记 isCorrect=true', () => {
    const base = { questionId: 'q', questionNo: 41, type: 'essay' as const, userAnswer: 'a', correctAnswer: 'b', isCorrect: null, score: 0, maxScore: 10, subjectArea: 'ds' as const };
    expect(applySelfScore(base, 6).isCorrect).toBe(true);    // 恰好 60%
    expect(applySelfScore(base, 10).isCorrect).toBe(true);
    expect(applySelfScore(base, 5).isCorrect).toBe(false);   // 50%
  });

  it('越界值被收敛到 [0, maxScore]，小数四舍五入', () => {
    const base = { questionId: 'q', questionNo: 41, type: 'essay' as const, userAnswer: 'a', correctAnswer: 'b', isCorrect: null, score: 0, maxScore: 13, subjectArea: 'ds' as const };
    expect(applySelfScore(base, 99).selfScore).toBe(13);
    expect(applySelfScore(base, -5).selfScore).toBe(0);
    expect(applySelfScore(base, 7.6).selfScore).toBe(8);
  });

  it('ESSAY_PASS_THRESHOLD 与 AI 评分阈值一致（0.6）', () => {
    expect(ESSAY_PASS_THRESHOLD).toBe(0.6);
  });
});

describe('recalcScores 与四科汇总', () => {
  it('自评进度重算：只累计已评大题', () => {
    const { meta, questions } = miniPaper();
    const result = buildRealExamResult({
      id: 'r1', userId: 'u1', questions,
      answers: { 'exam-2022-001': 'B' },
      meta, startedAt: 0, finishedAt: 1,
    });
    // 41 题自评 10/13，43 题未评
    const details = result.details.map(d =>
      d.questionId === 'exam-2022-041' ? applySelfScore(d, 10) : d,
    );
    const next = recalcScores({ ...result, details }, false);
    expect(next.objectiveScore).toBe(2);
    expect(next.subjectiveScore).toBe(10);
    expect(next.totalScore).toBe(12);
    expect(next.selfGradingComplete).toBe(false);
  });

  it('四科汇总：分数与满分按 subjectArea 聚合', () => {
    const { meta, questions } = miniPaper();
    const result = buildRealExamResult({
      id: 'r1', userId: 'u1', questions,
      answers: {},
      meta, startedAt: 0, finishedAt: 1,
    });
    const breakdown = getSubjectAreaBreakdown(result);
    const byArea = new Map(breakdown.map(b => [b.area, b]));
    // 3 道单选均落在 ds 边界（1-11），大题 41=ds 13 分、43=co 15 分
    expect(byArea.get('ds')!.maxScore).toBe(6 + 13);
    expect(byArea.get('co')!.maxScore).toBe(15);
    expect(byArea.get('os')!.maxScore).toBe(0);
    expect(byArea.get('cn')!.maxScore).toBe(0);
    expect(byArea.get('ds')!.score).toBe(0);
  });
});

describe('getRealExamMaxScore', () => {
  it('单选 2 分；大题查元数据；无元数据回退 maxScore/10', () => {
    const meta = getPaperMeta(2022)!;
    expect(getRealExamMaxScore(makeQuestion({ id: 'x-001' }), meta)).toBe(2);
    expect(getRealExamMaxScore(makeQuestion({ id: 'x-041', type: 'essay', options: undefined }), meta)).toBe(13);
    expect(getRealExamMaxScore(makeQuestion({ id: 'x-999', type: 'essay', options: undefined, maxScore: 12 }), meta)).toBe(12);
    expect(getRealExamMaxScore(makeQuestion({ id: 'x-999', type: 'essay', options: undefined }), meta)).toBe(10);
  });
});

describe('generateRealExamPaper 组卷', () => {
  it('不支持的年份抛错', async () => {
    await expect(generateRealExamPaper(1999)).rejects.toThrow('暂不支持');
  });

  it('题库数据为空抛错', async () => {
    const { loadExamQuestionsById } = await import('@/data/questions');
    vi.mocked(loadExamQuestionsById).mockResolvedValueOnce([]);
    await expect(generateRealExamPaper(2022)).rejects.toThrow('加载失败');
  });

  it('剔除 OCR 混入的畸形类型，仅保留单选与大题，按真实题号升序', async () => {
    const { loadExamQuestionsById } = await import('@/data/questions');
    // 乱序 + 混入 short-answer（畸形）
    vi.mocked(loadExamQuestionsById).mockResolvedValueOnce([
      makeQuestion({ id: 'exam-2022-043', type: 'essay', options: undefined }),
      makeQuestion({ id: 'exam-2022-002' }),
      makeQuestion({ id: 'exam-2022-099', type: 'short-answer', options: undefined }),
      makeQuestion({ id: 'exam-2022-001' }),
      makeQuestion({ id: 'exam-2022-041', type: 'essay', options: undefined }),
    ]);

    const paper = await generateRealExamPaper(2022);
    expect(paper.map(q => q.id)).toEqual([
      'exam-2022-001', 'exam-2022-002', 'exam-2022-041', 'exam-2022-043',
    ]);
  });
});

describe('findUngradedEssays 漏评守卫', () => {
  const essayIds = ['exam-2022-041', 'exam-2022-043'];

  it('全部已评（含 0 分）→ 无漏评', () => {
    // 0 分也是"已评"：自评 0 分是明确判断，不是漏评
    expect(findUngradedEssays(essayIds, { 'exam-2022-041': 0, 'exam-2022-043': 5 })).toEqual([]);
  });

  it('全部未评 → 返回全部 id', () => {
    expect(findUngradedEssays(essayIds, {})).toEqual(essayIds);
  });

  it('部分漏评 → 只返回漏评的 id（保序）', () => {
    expect(findUngradedEssays(essayIds, { 'exam-2022-043': 8 })).toEqual(['exam-2022-041']);
    expect(findUngradedEssays(essayIds, { 'exam-2022-041': 13 })).toEqual(['exam-2022-043']);
  });

  it('selfScores 含大题之外的多余键不影响结果', () => {
    expect(findUngradedEssays(essayIds, { 'exam-2022-001': 2, 'exam-2022-041': 1 })).toEqual(['exam-2022-043']);
  });

  it('空大题列表 → 恒无漏评', () => {
    expect(findUngradedEssays([], {})).toEqual([]);
  });
});
