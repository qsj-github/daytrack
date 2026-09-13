import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { PracticeRecord } from '@/types';

const { queueMock } = vi.hoisted(() => ({
  queueMock: vi.fn(() => [] as PracticeRecord[]),
}));

vi.mock('@/store/useWrongNoteStore', () => ({
  useWrongNoteStore: vi.fn(() => ({
    records: [],
    plans: [],
    getTodayReviewQueue: queueMock,
    getWrongNotesByPaper: () => new Map<string, PracticeRecord[]>(),
    getWrongNotesByKnowledgePoint: () => new Map<string, PracticeRecord[]>(),
  })),
  deriveMasteryLevel: () => 'learning',
}));

vi.mock('@/store/useCheckinStore', () => ({
  useCheckinStore: vi.fn(() => 7),
}));

vi.mock('@/data/questions', () => ({
  getQuestionById: () => ({ id: 'q-1', question: '二叉树的前序遍历结果是什么？' }),
}));

import WrongNoteDashboard from '../WrongNoteDashboard';

function makeRecord(): PracticeRecord {
  return {
    id: 'rec-001',
    questionId: 'q-1',
    userAnswer: 'B',
    correctAnswer: 'A',
    isCorrect: false,
    answeredAt: Date.now(),
    reviewedCount: 1,
    subject: '数据结构',
    source: 'exam',
  } as PracticeRecord;
}

function renderView(props: Partial<React.ComponentProps<typeof WrongNoteDashboard>> = {}) {
  const onNavigate = vi.fn();
  const onStartReview = vi.fn();
  const result = render(
    <WrongNoteDashboard
      allRecords={[makeRecord()]}
      genesByRecordId={new Map()}
      onStartReview={onStartReview}
      onNavigate={onNavigate}
      onAskTutor={() => {}}
      {...props}
    />,
  );
  return { ...result, onNavigate, onStartReview };
}

describe('WrongNoteDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queueMock.mockReturnValue([]);
  });

  it('渲染今日复习 Hero', () => {
    queueMock.mockReturnValue([makeRecord()]);
    renderView();
    expect(screen.getByText(/今日 1 道/)).toBeTruthy();
  });

  it('渲染四个统计卡', () => {
    renderView();
    expect(screen.getByText('总错题')).toBeTruthy();
    expect(screen.getByText('已掌握')).toBeTruthy();
    expect(screen.getByText('学习中')).toBeTruthy();
    expect(screen.getByText('薄弱')).toBeTruthy();
  });

  it('渲染复习方式四个入口', () => {
    renderView();
    expect(screen.getByText('智能复习')).toBeTruthy();
    expect(screen.getByText('按试卷')).toBeTruthy();
    expect(screen.getByText('按知识点')).toBeTruthy();
    expect(screen.getByText('AI 错因诊断')).toBeTruthy();
  });

  it('点击统计卡触发 onNavigate 带 filter', () => {
    const { onNavigate } = renderView();
    fireEvent.click(screen.getByText('已掌握'));
    expect(onNavigate).toHaveBeenCalledWith('manage', 'mastered');
  });

  it('渲染连续打卡天数', () => {
    renderView();
    expect(screen.getByText('7')).toBeTruthy();
  });
});