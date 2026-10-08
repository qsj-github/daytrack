/**
 * FlashcardPage 回归测试。
 *
 * 回归背景：
 * 1. 题目有时不显示 —— 题库 JSON 异步懒加载，同步 getQuestionById 只查内存缓存，
 *    未命中会误判题目缺失且评分静默失效。修复后：组牌前先 await initQuestionBank()，
 *    整副牌一次性预解析，切卡无异步窗口、不串内容。
 * 2. UI 极简化（Anki 风格）—— 正面只渲染题干（公式 + 选项）与"显示答案"按钮；
 *    背面显示答案 + 4 档评分（忘了/模糊/良好/简单）；移除 SM-2 调试参数与作答输入框。
 * 3. 科目白名单 —— 闪卡仅收录背诵记忆类科目（FLASHCARD_SUBJECTS），
 *    数学/英语等理解类科目与题库缺失的卡片被排除，完成态提示跳过计数。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FlashcardPage from '@/pages/FlashcardPage';
import { useAuthStore } from '@/store/useAuthStore';
import type { SM2Progress } from '@/types';

const { mockGetQuestionById, mockInitQuestionBank } = vi.hoisted(() => ({
  mockGetQuestionById: vi.fn(),
  mockInitQuestionBank: vi.fn(),
}));

vi.mock('@/data/questions', () => ({
  getQuestionById: mockGetQuestionById,
  initQuestionBank: mockInitQuestionBank,
}));

const { mockGetDueReviews, mockCalculateNextReview } = vi.hoisted(() => ({
  mockGetDueReviews: vi.fn(),
  mockCalculateNextReview: vi.fn(),
}));

vi.mock('@/services/sm2Service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getDueReviews: mockGetDueReviews,
  calculateNextReview: mockCalculateNextReview,
}));

const { mockGetExplanation } = vi.hoisted(() => ({
  mockGetExplanation: vi.fn(),
}));

vi.mock('@/services/aiExplanationService', () => ({
  getExplanation: mockGetExplanation,
}));

const { mockPracticeRecords } = vi.hoisted(() => ({
  mockPracticeRecords: {
    where: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('@/lib/db', () => ({
  db: { practiceRecords: mockPracticeRecords },
}));

// subject 必须是白名单真实取值（question.subject），不能写 '408' 这类不存在的值
const Q408 = {
  id: 'exam-408-2022-001',
  type: 'choice',
  question: '下列关于 $x^2$ 的说法正确的是',
  options: ['A. 选项甲', 'B. 选项乙', 'C. 选项丙', 'D. 选项丁'],
  answer: 'A',
  explanation: '解析：因为 $x^2 \\ge 0$。',
  source: 'exam',
  sourceLabel: '2022 真题',
  subject: '408计算机统考',
  difficulty: 'medium',
};

const Q408B = {
  ...Q408,
  id: 'exam-408-2022-002',
  question: '第二题题干关于 $x^3$',
  answer: 'B',
};

const QMATH = {
  ...Q408,
  id: 'exam-math2-2015-001',
  question: '数学题干求极限',
  subject: '考研数学',
};

// 配图题：relatedImages 存在但题干未内嵌 <img>（如 2013-004），闪卡必须补渲染图片
const QIMG = {
  ...Q408,
  id: 'exam-img-2013-004',
  question: '下图所示电路中，各触发器初态均为 0',
  relatedImages: ['/data/exams/exam-408-2013/imgs/img_q4_10.jpg'],
};

// 题干已内嵌 <img> 的题：relatedImages 不应再渲染，避免同一张图出现两次
const QINLINE = {
  ...Q408,
  id: 'exam-inline-img-1',
  question: '如图 <img src="/data/exams/exam-408-2022/imgs/img_q7_1.jpg"> 所示电路',
  relatedImages: ['/data/exams/exam-408-2022/imgs/img_q7_1.jpg'],
};

// 多选答案脏数据（王道教材 choice 题 answer='B,A'）：不做行级正误标色
const QMULTI = {
  ...Q408,
  id: 'textbook-ds-069',
  question: '下列哪些说法正确',
  answer: 'B,A',
};

// 大题解答配图：relatedImages 的图出现在 answer 文本中，不得渲染在正面（泄题）
const QANSWERFIG = {
  ...Q408,
  id: 'exam-essay-042',
  type: 'short-answer',
  options: [],
  question: '（10分）设包含4个数据元素的集合 S，各元素的查找概率相等',
  answer: '采用二叉排序树的形式。<img src="/data/exams/exam-408-2013/imgs/img_ans1.jpg" alt="答案配图">',
  relatedImages: ['/data/exams/exam-408-2013/imgs/img_ans1.jpg'],
};

function makeCard(questionId: string): SM2Progress {
  return {
    questionId,
    efFactor: 2.5,
    interval: 1,
    repetitions: 0,
    nextReviewAt: Date.now() - 1000,
    lastReviewAt: Date.now(),
    lastQuality: 4,
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <FlashcardPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useAuthStore.setState({ currentUser: { id: 'u-test', username: 'tester' } as never, isAuthenticated: true });
  mockInitQuestionBank.mockResolvedValue(undefined);
  mockGetExplanation.mockResolvedValue({ explanation: '解析内容', sources: [], rawSources: [], fromCache: false, failed: false });
  mockCalculateNextReview.mockReturnValue({ ...makeCard('x'), nextReviewAt: Date.now() + 86400000 });
  mockPracticeRecords.where.mockReturnValue({
    equals: vi.fn().mockReturnValue({
      filter: vi.fn().mockReturnValue({
        sortBy: vi.fn().mockResolvedValue([{ id: 'rec-1', userId: 'u-test', reviewedCount: 1 }]),
      }),
    }),
  });
  mockPracticeRecords.update.mockResolvedValue(undefined);
  mockGetDueReviews.mockResolvedValue([makeCard('exam-408-2022-001')]);
  mockGetQuestionById.mockImplementation((id: string) => {
    if (id === 'exam-408-2022-001') return Q408;
    if (id === 'exam-408-2022-002') return Q408B;
    if (id === 'exam-math2-2015-001') return QMATH;
    return undefined;
  });
});

afterEach(() => cleanup());

describe('FlashcardPage 题目显示回归（题库懒加载竞态）', () => {
  it('题库未加载完成时：先等待 initQuestionBank 再组牌，题干正常显示', async () => {
    // 模拟竞态：initQuestionBank 完成前题库缓存为空
    let loaded = false;
    mockGetQuestionById.mockImplementation((id: string) => (loaded && id === 'exam-408-2022-001' ? Q408 : undefined));
    mockInitQuestionBank.mockImplementation(async () => {
      loaded = true;
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/关于/)).toBeInTheDocument();
    });
    expect(mockInitQuestionBank).toHaveBeenCalled();
    // 不应永远停留在加载中占位
    expect(screen.queryByText('加载中...')).not.toBeInTheDocument();
  });

  it('题库加载后仍查不到题（孤儿记录）：卡片被排除，完成态提示跳过计数', async () => {
    mockGetQuestionById.mockReturnValue(undefined);

    renderPage();

    expect(await screen.findByText(/当前没有待复习的卡片/)).toBeInTheDocument();
    expect(screen.getByText(/另有 1 张卡片不在闪卡范围/)).toBeInTheDocument();
  });
});

describe('FlashcardPage 科目白名单（数学/英语不进闪卡）', () => {
  it('数学卡片被排除，完成态显示跳过计数；408 卡片正常复习', async () => {
    mockGetDueReviews.mockResolvedValue([makeCard('exam-408-2022-001'), makeCard('exam-math2-2015-001')]);

    renderPage();

    // 牌组只有 408 卡：进度为 1 / 1，且不出现数学题干
    expect(await screen.findByText(/关于/)).toBeInTheDocument();
    expect(screen.queryByText(/数学题干/)).not.toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /显示答案/ }));
    fireEvent.click(await screen.findByRole('button', { name: /良好/ }));

    expect(await screen.findByText(/复习完成/)).toBeInTheDocument();
    expect(screen.getByText(/另有 1 张卡片不在闪卡范围/)).toBeInTheDocument();
  });
});

describe('FlashcardPage Anki 极简 UI', () => {
  it('正面渲染题干与全部选项，只有"显示答案"按钮，无作答输入框', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/选项甲/)).toBeInTheDocument();
    });
    expect(screen.getByText(/选项乙/)).toBeInTheDocument();
    expect(screen.getByText(/选项丁/)).toBeInTheDocument();
    // 公式渲染为 KaTeX 节点而非 $...$ 原文
    expect(document.querySelector('.katex')).not.toBeNull();
    expect(screen.getByRole('button', { name: /显示答案/ })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/输入你的答案/)).not.toBeInTheDocument();
  });

  it('正面不显示 SM-2 调试参数（EF / 间隔 / 连续正确）', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /显示答案/ })).toBeInTheDocument();
    });
    expect(screen.queryByText(/EF:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/间隔:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/连续正确/)).not.toBeInTheDocument();
  });

  it('点击显示答案后：展示正确答案与 4 档评分按钮（忘了/模糊/良好/简单）', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /显示答案/ }));

    expect(await screen.findByText(/正确答案/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /忘了/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /模糊/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /良好/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /简单/ })).toBeInTheDocument();
    // 6 档旧文案不再出现
    expect(screen.queryByText(/完全不会/)).not.toBeInTheDocument();
    expect(screen.queryByText(/严重错误/)).not.toBeInTheDocument();
  });

  it('评分后推进到完成态并回写 SM-2 记录', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /显示答案/ }));
    fireEvent.click(await screen.findByRole('button', { name: /良好/ }));

    expect(await screen.findByText(/复习完成/)).toBeInTheDocument();
    // 评分必须重新进入上行同步 outbox（syncStatus='pending'），否则多端 SM-2 状态漂移
    // 并就地追加复习历史（quality 4 → 良好），SM-2 状态演变可追溯
    expect(mockPracticeRecords.update).toHaveBeenCalledWith(
      'rec-1',
      expect.objectContaining({
        syncStatus: 'pending',
        reviewedCount: 2,
        reviewHistory: [{ at: expect.any(Number), quality: 4, interval: 1 }],
      }),
    );
  });
});

describe('FlashcardPage 切卡不串内容（回归）', () => {
  it('评分第 1 张后切到第 2 张，题干正确刷新为新卡内容', async () => {
    mockGetDueReviews.mockResolvedValue([makeCard('exam-408-2022-001'), makeCard('exam-408-2022-002')]);

    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /显示答案/ }));
    fireEvent.click(await screen.findByRole('button', { name: /良好/ }));

    // 旧实现切卡时旧题干/背面状态可能残留，新实现整副牌预解析 + goNext 重置
    expect(await screen.findByText(/第二题题干/)).toBeInTheDocument();
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /显示答案/ })).toBeInTheDocument();
  });
});

describe('FlashcardPage 选项点选', () => {
  it('点击正确选项：翻面且该选项标绿，其余不变红', async () => {
    const { container } = renderPage();

    await screen.findByText(/关于/);
    fireEvent.click(screen.getByText(/选项甲/)); // Q408 答案为 A

    expect(await screen.findByText(/正确答案/)).toBeInTheDocument();
    const rowA = container.querySelector('[data-option-row="A"]');
    expect(rowA?.className).toContain('bg-green-50');
    expect(rowA?.tagName).toBe('DIV'); // 翻面后选项不再可点
    expect(container.querySelector('[data-option-row="B"]')?.className).not.toContain('bg-red-50');
  });

  it('点击错误选项：所选标红、正确项标绿', async () => {
    const { container } = renderPage();

    await screen.findByText(/关于/);
    fireEvent.click(screen.getByText(/选项乙/)); // B，错误

    expect(await screen.findByText(/正确答案/)).toBeInTheDocument();
    expect(container.querySelector('[data-option-row="B"]')?.className).toContain('bg-red-50');
    expect(container.querySelector('[data-option-row="A"]')?.className).toContain('bg-green-50');
  });

  it('下一张卡不残留上一张的选项标色，恢复可点选', async () => {
    mockGetDueReviews.mockResolvedValue([makeCard('exam-408-2022-001'), makeCard('exam-408-2022-002')]);
    const { container } = renderPage();

    await screen.findByText(/关于/);
    fireEvent.click(screen.getByText(/选项乙/)); // 错选 B
    fireEvent.click(await screen.findByRole('button', { name: /良好/ }));

    expect(await screen.findByText(/第二题题干/)).toBeInTheDocument();
    const rowA = container.querySelector('[data-option-row="A"]');
    expect(rowA?.tagName).toBe('BUTTON');
    expect(rowA?.className).not.toContain('bg-red-50');
    expect(rowA?.className).not.toContain('bg-green-50');
  });
});

describe('FlashcardPage 边界修复回归', () => {
  it('配图题：题干未内嵌 <img> 时渲染 relatedImages', async () => {
    mockGetDueReviews.mockResolvedValue([makeCard('exam-img-2013-004')]);
    mockGetQuestionById.mockImplementation((id: string) => (id === 'exam-img-2013-004' ? QIMG : undefined));
    const { container } = renderPage();

    await screen.findByText(/下图所示电路/);
    expect(container.querySelector('img[src*="img_q4_10"]')).not.toBeNull();
  });

  it('题干已内嵌 <img> 时：relatedImages 不重复渲染', async () => {
    mockGetDueReviews.mockResolvedValue([makeCard('exam-inline-img-1')]);
    mockGetQuestionById.mockImplementation((id: string) => (id === 'exam-inline-img-1' ? QINLINE : undefined));
    const { container } = renderPage();

    await screen.findByText(/所示电路/);
    expect(container.querySelectorAll('img')).toHaveLength(1);
  });

  it('多选答案（B,A）：点选后不做正误标色，答案原文照常显示', async () => {
    mockGetDueReviews.mockResolvedValue([makeCard('textbook-ds-069')]);
    mockGetQuestionById.mockImplementation((id: string) => (id === 'textbook-ds-069' ? QMULTI : undefined));
    const { container } = renderPage();

    await screen.findByText(/下列哪些说法正确/);
    fireEvent.click(screen.getByText(/选项乙/));
    expect(await screen.findByText(/B,A/)).toBeInTheDocument();
    expect(container.querySelector('[data-option-row="B"]')?.className).not.toContain('bg-red-50');
    expect(container.querySelector('[data-option-row="A"]')?.className).not.toContain('bg-green-50');
  });

  it('解答配图（answer 中已引用）：正面不渲染，翻面后随答案框出现', async () => {
    mockGetDueReviews.mockResolvedValue([makeCard('exam-essay-042')]);
    mockGetQuestionById.mockImplementation((id: string) => (id === 'exam-essay-042' ? QANSWERFIG : undefined));
    const { container } = renderPage();

    await screen.findByText(/查找概率相等/);
    expect(container.querySelectorAll('img')).toHaveLength(0); // 正面无解答配图

    fireEvent.click(screen.getByRole('button', { name: /显示答案/ }));
    expect(await screen.findByText(/二叉排序树/)).toBeInTheDocument();
    expect(container.querySelectorAll('img')).toHaveLength(1); // 背面随答案显示
  });

  it('题库加载失败：显示失败状态与重试入口，而非"没有待复习卡片"', async () => {
    mockInitQuestionBank.mockRejectedValue(new Error('bank load failed'));

    renderPage();

    expect(await screen.findByText(/题库加载失败/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /刷新重试/ })).toBeInTheDocument();
    expect(screen.queryByText(/当前没有待复习的卡片/)).not.toBeInTheDocument();
  });
});

describe('FlashcardPage 键盘快捷键（Anki 惯例）', () => {
  it('空格翻面，按 4 评分推进到完成态', async () => {
    renderPage();

    await screen.findByRole('button', { name: /显示答案/ });
    fireEvent.keyDown(window, { key: ' ' });

    // 翻面动画 300ms 后进入背面
    expect(await screen.findByText(/正确答案/)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '4' });
    expect(await screen.findByText(/复习完成/)).toBeInTheDocument();
    expect(mockPracticeRecords.update).toHaveBeenCalled();
  });
});
