import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SelfGradingPanel } from '../SelfGradingPanel';
import type { PracticeQuestion } from '@/types';

// 渲染 mathHtml 会触发 KaTeX 导入，mock 为透传字符串以保持测试稳定
vi.mock('@/utils/mathHtml', () => ({
  renderMathHtml: (s: string) => s,
}));

const question: PracticeQuestion = {
  id: 'exam-408-2022-041',
  type: 'essay',
  question: '设计一个高效的算法判定二叉搜索树。',
  answer: '中序遍历，判断是否严格递增。',
  explanation: '利用中序遍历的升序性质，记录前驱结点值比较。',
  scoringPoints: [
    { point: '(1) 算法思想', score: 6 },
    { point: '(2) 代码实现', score: 7 },
  ],
  source: 'exam',
  subject: '408计算机统考',
  difficulty: 'hard',
};

interface RenderProps {
  questionNo?: number;
  maxScore?: number;
  userAnswer?: string;
  selfScore?: number;
  index?: number;
  total?: number;
  onGrade?: (s: number) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onFinish?: () => void;
}

function renderPanel(props: RenderProps = {}) {
  const onGrade = props.onGrade ?? vi.fn();
  const onPrev = props.onPrev ?? vi.fn();
  const onNext = props.onNext ?? vi.fn();
  const onFinish = props.onFinish ?? vi.fn();
  render(
    <SelfGradingPanel
      question={question}
      questionNo={props.questionNo ?? 41}
      maxScore={props.maxScore ?? 13}
      userAnswer={props.userAnswer ?? '我的作答内容'}
      selfScore={props.selfScore}
      index={props.index ?? 0}
      total={props.total ?? 3}
      onGrade={onGrade}
      onPrev={onPrev}
      onNext={onNext}
      onFinish={onFinish}
    />,
  );
  return { onGrade, onPrev, onNext, onFinish };
}

describe('SelfGradingPanel 大题自评面板', () => {
  it('渲染题号/满分、进度、我的作答与参考答案（参考答按原文透传）', () => {
    renderPanel({ questionNo: 41, maxScore: 13 });
    expect(screen.getByText('第 41 题 · 满分 13')).toBeInTheDocument();
    expect(screen.getByText('自评进度 1/3')).toBeInTheDocument();
    expect(screen.getByText('我的作答')).toBeInTheDocument();
    expect(screen.getByText('我的作答内容')).toBeInTheDocument();
    expect(screen.getByText('参考答案')).toBeInTheDocument();
    expect(screen.getByText('中序遍历，判断是否严格递增。')).toBeInTheDocument();
  });

  it('未作答时显示"（未作答）"占位', () => {
    renderPanel({ userAnswer: '' });
    expect(screen.getByText('（未作答）')).toBeInTheDocument();
  });

  it('参考解析默认折叠，点击展开后显示解析；评分点常驻渲染', () => {
    renderPanel();
    expect(screen.getByText('展开详细解析')).toBeInTheDocument();
    // 解析内容默认隐藏
    expect(screen.queryByText(/利用中序遍历的升序性质/)).not.toBeInTheDocument();
    // 评分点不在解析折叠区内，始终可见
    expect(screen.getByText('评分点参考')).toBeInTheDocument();
    expect(screen.getByText('(1) 算法思想（6 分）')).toBeInTheDocument();

    fireEvent.click(screen.getByText('展开详细解析'));
    expect(screen.getByText('收起详细解析')).toBeInTheDocument();
    expect(screen.getByText(/利用中序遍历的升序性质/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('收起详细解析'));
    expect(screen.getByText('展开详细解析')).toBeInTheDocument();
  });

  it('未自评时不显示得分徽章，滑块值为 0', () => {
    renderPanel({ selfScore: undefined });
    expect(screen.queryByText(/自评 \d+\/\d+/)).not.toBeInTheDocument();
    // "0" 与 "/13" 分属外层 span 的直接文本与子元素，getNodeText 只取直接文本，故分别断言
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('/13')).toBeInTheDocument();
  });

  it('已自评显示"自评 n/满分"徽章（得分率 ≥60% 用绿色可用文案验证存在性）', () => {
    renderPanel({ selfScore: 8 });
    expect(screen.getByText('自评 8/13')).toBeInTheDocument();
  });

  it('滑块拖动触发 onGrade，越界由 input 约束（max=满分数）', () => {
    const { onGrade } = renderPanel({ maxScore: 13 });
    const slider = screen.getByRole('slider') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '7' } });
    expect(onGrade).toHaveBeenCalledWith(7);
    expect(Number(slider.max)).toBe(13);
    expect(Number(slider.min)).toBe(0);
  });

  it('"0 分"与"满分"快捷按钮分别 onGrade(0)/onGrade(maxScore)', () => {
    const { onGrade } = renderPanel({ maxScore: 13 });
    fireEvent.click(screen.getByRole('button', { name: '0 分' }));
    expect(onGrade).toHaveBeenCalledWith(0);
    fireEvent.click(screen.getByRole('button', { name: '满分' }));
    expect(onGrade).toHaveBeenCalledWith(13);
  });

  it('非最后一题：显示"下一题"，上一题可按；index=0 时上一题禁用', () => {
    const { onPrev, onNext } = renderPanel({ index: 1, total: 3 });
    const prevBtn = screen.getByRole('button', { name: /上一题/ });
    expect(prevBtn).not.toBeDisabled();
    fireEvent.click(prevBtn);
    expect(onPrev).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /下一题/ }));
    expect(onNext).toHaveBeenCalled();
  });

  it('index=0 时"上一题"禁用且不触发', () => {
    const { onPrev } = renderPanel({ index: 0 });
    const prevBtn = screen.getByRole('button', { name: /上一题/ });
    expect(prevBtn).toBeDisabled();
    fireEvent.click(prevBtn);
    expect(onPrev).not.toHaveBeenCalled();
  });

  it('最后一题显示"完成自评"而非"下一题"，点击触发 onFinish', () => {
    const { onNext, onFinish } = renderPanel({ index: 2, total: 3 });
    expect(screen.queryByRole('button', { name: /下一题/ })).not.toBeInTheDocument();
    const finishBtn = screen.getByRole('button', { name: /完成自评/ });
    fireEvent.click(finishBtn);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onNext).not.toHaveBeenCalledTimes(1);
  });
});