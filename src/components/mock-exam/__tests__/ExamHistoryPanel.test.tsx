import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ExamHistoryPanel } from '../ExamHistoryPanel';
import type { MockExamResult } from '@/types';

// recharts 在 jsdom 无真实宽高，mock 为轻量组件以控制趋势图渲染判断
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  LineChart: () => <div data-testid="line-chart" />,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
}));

function makeResult(overrides: Partial<MockExamResult>): MockExamResult {
  return {
    id: 'r1',
    userId: 'u1',
    year: 2022,
    examId: 'exam-408-2022',
    objectiveScore: 80,
    subjectiveScore: 35,
    totalScore: 115,
    fullScore: 150,
    duration: 7200000,
    startedAt: 0,
    finishedAt: new Date('2026-09-01T08:00:00').getTime(),
    selfGradingComplete: true,
    details: [],
    ...overrides,
  };
}

function renderPanel(results: MockExamResult[]) {
  const onResume = vi.fn();
  const onDelete = vi.fn();
  const onNewExam = vi.fn();
  const view = render(
    <ExamHistoryPanel
      results={results}
      onResume={onResume}
      onDelete={onDelete}
      onNewExam={onNewExam}
    />,
  );
  return { onResume, onDelete, onNewExam, unmount: view.unmount };
}

describe('ExamHistoryPanel 历史成绩面板', () => {
  it('空记录时显示空态与"开始第一次整卷模考"，点击触发 onNewExam', () => {
    const { onNewExam } = renderPanel([]);
    expect(screen.getByText('还没有整卷模考记录')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /开始第一次整卷模考/ }));
    expect(onNewExam).toHaveBeenCalledTimes(1);
  });

  it('渲染年份、状态徽章、主客观分项、总分与时长', () => {
    renderPanel([makeResult({ year: 2023 })]);
    expect(screen.getByText('2023 年 408')).toBeInTheDocument();
    expect(screen.getByText('已完成')).toBeInTheDocument();
    expect(screen.getByText(/客观 80 \+ 主观 35/)).toBeInTheDocument();
    expect(screen.getByText('115')).toBeInTheDocument();
    expect(screen.getByText('/150')).toBeInTheDocument();
    expect(screen.getByText(/120min/)).toBeInTheDocument(); // 7200000ms = 120min
  });

  it('未完成记录显示"自评未完成"与"继续自评"，点击触发 onResume；已完成不显示继续自评', () => {
    const { onResume } = renderPanel([
      makeResult({ id: 'done', selfGradingComplete: true }),
      makeResult({ id: 'unfinished', selfGradingComplete: false }),
    ]);
    expect(screen.getByText('自评未完成')).toBeInTheDocument();
    expect(screen.getAllByText('继续自评')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /继续自评/ }));
    expect(onResume).toHaveBeenCalledWith(expect.objectContaining({ id: 'unfinished' }));
  });

  it('删除按钮触发 onDelete(id)', () => {
    const { onDelete } = renderPanel([makeResult({ id: 'r-abc' })]);
    const delBtn = screen.getByTitle('删除记录');
    fireEvent.click(delBtn);
    expect(onDelete).toHaveBeenCalledWith('r-abc');
  });

  it('≥2 条已完成记录时渲染总分趋势图；<2 条已完成后不渲染', () => {
    const first = renderPanel([
      makeResult({ id: 'a', finishedAt: 1000 }),
      makeResult({ id: 'b', finishedAt: 2000 }),
    ]);
    expect(screen.getByText('总分趋势')).toBeInTheDocument();
    expect(screen.getByTestId('line-chart')).toBeInTheDocument();
    first.unmount();

    // 仅 1 条已完成 + 1 条未完成 → trendData 长度 1，无趋势图
    renderPanel([
      makeResult({ id: 'done', selfGradingComplete: true, finishedAt: 1000 }),
      makeResult({ id: 'unfinished', selfGradingComplete: false, finishedAt: 2000 }),
    ]);
    expect(screen.queryByText('总分趋势')).not.toBeInTheDocument();
  });
});