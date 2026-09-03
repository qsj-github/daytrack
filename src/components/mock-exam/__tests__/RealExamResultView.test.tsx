import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RealExamResultView } from '../RealExamResultView';
import type { MockExamResult, MockExamQuestionDetail } from '@/types';

// 四科汇总来自 mockExamService，mock 为可控固定值
vi.mock('@/services/mockExamService', () => ({
  getSubjectAreaBreakdown: vi.fn(() => [
    { area: 'ds', score: 88, maxScore: 113 },
    { area: 'co', score: 0, maxScore: 0 },
    { area: 'os', score: 0, maxScore: 0 },
    { area: 'cn', score: 0, maxScore: 0 },
  ]),
}));

function choiceDetail(questionNo: number, overrides: Partial<MockExamQuestionDetail> = {}): MockExamQuestionDetail {
  return {
    questionId: `exam-408-2022-${String(questionNo).padStart(3, '0')}`,
    questionNo,
    type: 'choice',
    userAnswer: 'B',
    correctAnswer: 'B',
    isCorrect: true,
    score: 2,
    maxScore: 2,
    subjectArea: 'ds',
    ...overrides,
  };
}

const detailDetail: MockExamQuestionDetail = {
  questionId: 'exam-408-2022-041',
  questionNo: 41,
  type: 'essay',
  userAnswer: '我的大题作答',
  correctAnswer: '参考答案',
  isCorrect: true,
  score: 8,
  maxScore: 13,
  subjectArea: 'ds',
  selfScore: 8,
};

function makeResult(overrides: Partial<MockExamResult> = {}): MockExamResult {
  return {
    id: 'r1',
    userId: 'u1',
    year: 2022,
    examId: 'exam-408-2022',
    objectiveScore: 80,
    subjectiveScore: 8,
    totalScore: 88,
    fullScore: 150,
    duration: 60000,
    startedAt: 0,
    finishedAt: 60000,
    selfGradingComplete: true,
    details: [
      choiceDetail(1),
      choiceDetail(2, { questionNo: 2, userAnswer: 'A', correctAnswer: 'B', isCorrect: false, score: 0 }),
      detailDetail,
    ],
    ...overrides,
  };
}

function renderView(result: MockExamResult, overrides: { note?: string } = {}) {
  const onRetry = vi.fn();
  const onBackHome = vi.fn();
  render(
    <RealExamResultView
      result={result}
      year={result.year}
      note={overrides.note}
      onRetry={onRetry}
      onBackHome={onBackHome}
    />,
  );
  return { onRetry, onBackHome };
}

describe('RealExamResultView 真题整卷结果页', () => {
  it('渲染总分/满分、年份得分率与主客观分项', () => {
    renderView(makeResult());
    expect(screen.getAllByText('88').length).toBeGreaterThan(0);
    expect(screen.getByText('/ 150')).toBeInTheDocument();
    expect(screen.getByText('2022 年 408 真题 · 得分率 59%')).toBeInTheDocument(); // 88/150 = 58.7% → 59%
    expect(screen.getByText('客观题（自动判）')).toBeInTheDocument();
    expect(screen.getByText('主观题（自评）')).toBeInTheDocument();
    expect(screen.getByText('1min')).toBeInTheDocument(); // floor(60000/60000) = 1
  });

  it('渲染四科得分（含科目名与分数）', () => {
    renderView(makeResult());
    expect(screen.getByText('四科得分')).toBeInTheDocument();
    // '数据结构' 会同时出现在四科区与综合应用题明细，用 getAllByText 断言存在
    expect(screen.getAllByText('数据结构').length).toBeGreaterThan(0);
    expect(screen.getByText(/88\/113/)).toBeInTheDocument();
  });

  it('渲染大题自评明细与未自评占位', () => {
    const result = makeResult({
      details: [
        detailDetail,
        { ...detailDetail, questionId: 'exam-408-2022-043', questionNo: 43, selfScore: undefined, score: 0, isCorrect: null, maxScore: 15 },
      ],
      subjectiveScore: 8,
    });
    renderView(result);
    expect(screen.getByText('综合应用题（2 题 · 8/28 分）')).toBeInTheDocument();
    expect(screen.getAllByText(/第 41 题/)[0]).toBeInTheDocument();
    expect(screen.getByText('8/13')).toBeInTheDocument();
    expect(screen.getByText('未自评')).toBeInTheDocument();
  });

  it('单选题网格展示对错计数', () => {
    renderView(makeResult());
    expect(screen.getByText('单选题（答对 1/2）')).toBeInTheDocument();
  });

  it('客观题错题展开后显示你的答案与正确答案', () => {
    renderView(makeResult());
    expect(screen.getByText('客观题错题（1 题）')).toBeInTheDocument();
    expect(screen.getByText('No.2')).toBeInTheDocument();
    // 展开前不显示答案行
    expect(screen.queryByText('正确答案：')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('No.2'));
    expect(screen.getByText(/你的答案：/)).toHaveTextContent('A');
    expect(screen.getByText(/正确答案：/)).toHaveTextContent('B');
  });

  it('自评未完成时提示主观题得分只含已评部分', () => {
    renderView(makeResult({ selfGradingComplete: false }));
    expect(screen.getByText('大题自评未完成，主观题得分只含已评部分')).toBeInTheDocument();
  });

  it('note 透传展示', () => {
    renderView(makeResult(), { note: '2020 年缺 1 道单选' });
    expect(screen.getByText('2020 年缺 1 道单选')).toBeInTheDocument();
  });

  it('点击"再来一套"触发 onRetry，"返回"触发 onBackHome', () => {
    const { onRetry, onBackHome } = renderView(makeResult());
    fireEvent.click(screen.getByRole('button', { name: /再来一套/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /返回/ }));
    expect(onBackHome).toHaveBeenCalledTimes(1);
  });
});