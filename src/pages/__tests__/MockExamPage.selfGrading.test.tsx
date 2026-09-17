/**
 * MockExamPage 真题整卷自评流程集成测试（迷你 4 题卷：2 单选 + 2 大题，2025 元数据 41=13 / 42=10）
 *
 * 覆盖:
 * - 漏评大题点"完成自评"被拦截：toast 提示 + 停留自评页 + selfGradingComplete 保持 false 可续评
 * - 补评后完成 → 成绩正确落库（回归：漏评成绩被永久锁死的 bug）
 * - 全部自评完成 → 整卷成绩 / 大题练习记录（score/scoreRate）/ 学习进度正确落库
 * - "稍后再评" → 历史页"继续自评"续评闭环（定位第一道未评大题、已评分数保留）
 * - 续评加载失败 → toast 提示且不崩溃（回归：handleResumeGrading 无 catch 的 unhandled rejection）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MockExamPage } from '@/pages/MockExamPage';
import { useAuthStore } from '@/store/useAuthStore';
import { db } from '@/lib/db';
import type { MockExamResult, PracticeQuestion, User } from '@/types';
import type * as QuestionsModule from '@/data/questions';
import type * as PracticeSyncModule from '@/services/sync/practiceSync';

const {
  mockToast, mockLoadExamQuestionsById, mockFlushPendingSync,
  mockEndSession, mockProcessCorrectAnswer, mockProcessWrongAnswer,
} = vi.hoisted(() => ({
  mockToast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn(), loading: vi.fn() }),
  mockLoadExamQuestionsById: vi.fn(),
  mockFlushPendingSync: vi.fn(),
  mockEndSession: vi.fn(),
  mockProcessCorrectAnswer: vi.fn(),
  mockProcessWrongAnswer: vi.fn(async () => true),
}));

vi.mock('react-hot-toast', () => ({ default: mockToast, __esModule: true }));

vi.mock('@/data/questions', async (importOriginal) => {
  const actual = await importOriginal<typeof QuestionsModule>();
  return { ...actual, loadExamQuestionsById: mockLoadExamQuestionsById };
});

vi.mock('@/services/sync/practiceSync', async (importOriginal) => {
  const actual = await importOriginal<typeof PracticeSyncModule>();
  return { ...actual, flushPendingSync: mockFlushPendingSync };
});

// 云同步统一离线：整卷页 mount 时 syncMockExamResultsWithCloud 静默降级
vi.mock('@/services/api', () => ({
  api: {
    get: vi.fn(async () => { throw new Error('offline'); }),
    post: vi.fn(async () => { throw new Error('offline'); }),
    delete: vi.fn(async () => { throw new Error('offline'); }),
  },
}));

// 错题本 store mock：隔离 AI 诊断副作用（本卷单选全对，只应触达 processCorrectAnswer）
vi.mock('@/store/useWrongNoteStore', () => ({
  useWrongNoteStore: Object.assign(vi.fn(() => ({ plans: [] })), {
    getState: () => ({
      plans: [] as unknown[],
      endSession: mockEndSession,
      processCorrectAnswer: mockProcessCorrectAnswer,
      processWrongAnswer: mockProcessWrongAnswer,
    }),
  }),
}));

const USER = { id: 'u-test', username: 'tester' } as unknown as User;

function makeChoice(id: string, answer: string): PracticeQuestion {
  return {
    id,
    type: 'choice',
    question: `<p>选择题题干 ${id}</p>`,
    options: ['A. 选项一', 'B. 选项二', 'C. 选项三', 'D. 选项四'],
    answer,
    source: 'exam',
    sourceLabel: '测试真题',
    subject: '408计算机统考',
    difficulty: 'medium',
    year: 2025,
    nodeId: 'ds-1',
  };
}

function makeEssay(id: string, answer: string): PracticeQuestion {
  return {
    id,
    type: 'essay',
    question: `<p>大题题干 ${id}</p>`,
    answer,
    source: 'exam',
    sourceLabel: '测试真题',
    subject: '408计算机统考',
    difficulty: 'hard',
    year: 2025,
    nodeId: 'ds-2',
    maxScore: 10,
  };
}

// 题号升序：2 单选 + 2 大题（2025 元数据 essays 41=13 ds / 42=10 ds）
const FIXTURE_PAPER: PracticeQuestion[] = [
  makeChoice('exam-408-2025-001', 'A'),
  makeChoice('exam-408-2025-002', 'B'),
  makeEssay('exam-408-2025-041', '参考答案 41'),
  makeEssay('exam-408-2025-042', '参考答案 42'),
];

function renderPage() {
  return render(
    <MemoryRouter>
      <MockExamPage />
    </MemoryRouter>,
  );
}

/** 空安全读取库中唯一一条整卷成绩（noUncheckedIndexedAccess 下不裸取 [0]） */
async function readSingleResult(): Promise<MockExamResult> {
  const rows = await db.mockExamResults.toArray();
  if (rows.length !== 1 || !rows[0]) {
    throw new Error(`expect exactly 1 mock exam result, got ${rows.length}`);
  }
  return rows[0];
}

/** 进入真题整卷并交卷：单选全对，大题未作答，直接进入自评阶段 */
async function submitPaper() {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: '真题整卷' }));
  fireEvent.click(await screen.findByRole('button', { name: '开始整卷模考' }));
  await screen.findByText(/第\s*1\s*题/);

  const clickOption = (letter: string) => {
    const btn = document.querySelector(`[data-option-letter="${letter}"]`);
    expect(btn).toBeTruthy();
    fireEvent.click(btn!);
  };
  clickOption('A');
  fireEvent.click(screen.getByRole('button', { name: '下一题' }));
  // 锚定整串：essay 阶段"第 N 题"会同时出现在大题卡头部/折叠摘要，须只匹配状态栏
  await screen.findByText(/^第 2 题$/);
  clickOption('B');
  fireEvent.click(screen.getByRole('button', { name: '下一题' }));
  await screen.findByText(/^第 41 题$/);
  fireEvent.click(screen.getByRole('button', { name: '下一题' }));
  await screen.findByText(/^第 42 题$/);
  fireEvent.click(screen.getByRole('button', { name: '交卷' }));
  await screen.findByText(/自评进度 1\/2/);
}

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  await Promise.all([
    db.practiceRecords.clear(),
    db.mockExamResults.clear(),
    db.subjectProgress.clear(),
  ]);
  mockLoadExamQuestionsById.mockImplementation(async (examId: string) =>
    examId === 'exam-408-2025' ? FIXTURE_PAPER.map(q => ({ ...q })) : [],
  );
  useAuthStore.setState({ currentUser: USER, isAuthenticated: true });
});

afterEach(() => cleanup());

describe('MockExamPage 真题整卷自评流程', () => {
  it('漏评大题点"完成自评"被拦截：toast 提示、停留自评页、成绩保持可续评，补评后可正常完成', async () => {
    await submitPaper();

    // 交卷即落库：未评任何大题时为未完成态
    let saved = await readSingleResult();
    expect(saved.selfGradingComplete).toBe(false);
    expect(saved.totalScore).toBe(4); // 2 道单选全对

    // 不评 41，跳到 42（最后一题）直接点完成自评 → 拦截
    fireEvent.click(screen.getByRole('button', { name: '下一题' }));
    await screen.findByText(/自评进度 2\/2/);
    fireEvent.click(screen.getByRole('button', { name: '完成自评' }));

    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith(expect.stringContaining('未自评')),
    );
    // 停留在自评界面（未进入结果页）
    expect(screen.getByText(/自评进度 2\/2/)).toBeTruthy();
    // 数据库中成绩仍为未完成态，漏评大题无 selfScore
    saved = await readSingleResult();
    expect(saved.selfGradingComplete).toBe(false);
    expect(saved.details.find(d => d.questionNo === 41)?.selfScore).toBeUndefined();

    // 补评全部大题后可正常完成
    fireEvent.click(screen.getByRole('button', { name: '满分' })); // 42 → 10
    fireEvent.click(screen.getByRole('button', { name: '上一题' }));
    await screen.findByText(/自评进度 1\/2/);
    fireEvent.click(screen.getByRole('button', { name: '满分' })); // 41 → 13
    fireEvent.click(screen.getByRole('button', { name: '下一题' }));
    fireEvent.click(screen.getByRole('button', { name: '完成自评' }));

    await vi.waitFor(async () => {
      const rec = await readSingleResult();
      expect(rec.selfGradingComplete).toBe(true);
      expect(rec.subjectiveScore).toBe(23); // 13 + 10
      expect(rec.totalScore).toBe(27);      // 4 + 23
    });
    await screen.findByText(/得分率/); // 结果页渲染
  });

  it('全部自评后完成：整卷成绩、大题练习记录（score/scoreRate）、学习进度正确落库', async () => {
    await submitPaper();
    fireEvent.click(screen.getByRole('button', { name: '满分' })); // 41 → 13
    fireEvent.click(screen.getByRole('button', { name: '下一题' }));
    fireEvent.click(screen.getByRole('button', { name: '满分' })); // 42 → 10
    fireEvent.click(screen.getByRole('button', { name: '完成自评' }));

    await vi.waitFor(async () => {
      const rec = await readSingleResult();
      expect(rec.selfGradingComplete).toBe(true);
      expect(rec.objectiveScore).toBe(4);
      expect(rec.subjectiveScore).toBe(23);
      expect(rec.totalScore).toBe(27);
      expect(rec.fullScore).toBe(150);
    });
    expect(mockToast.error).not.toHaveBeenCalledWith(expect.stringContaining('未自评'));
    await screen.findByText(/得分率/);

    // 大题练习记录：含 SM-2、得分与得分率，userAnswer 为自评页前作答
    const records = await db.practiceRecords.toArray();
    const essayRecs = records.filter(r => r.questionId.endsWith('-041') || r.questionId.endsWith('-042'));
    expect(essayRecs).toHaveLength(2);
    const rec41 = essayRecs.find(r => r.questionId.endsWith('-041'));
    const rec42 = essayRecs.find(r => r.questionId.endsWith('-042'));
    if (!rec41 || !rec42) throw new Error(`essay records missing, got ${essayRecs.length}`);
    expect(rec41.score).toBe(13);
    expect(rec41.maxScore).toBe(13);
    expect(rec41.scoreRate).toBe(1);
    expect(rec41.isCorrect).toBe(true);
    expect(rec42.score).toBe(10);
    expect(rec42.isCorrect).toBe(true);

    // 学习进度：recordMockExamScore('408计算机统考', 27, 150)
    const progress = await db.subjectProgress.get(`${USER.id}-408计算机统考`);
    expect(progress?.mockExamScores[0]).toMatchObject({ score: 27, total: 150 });
  });

  it('稍后再评保存进度，历史页"继续自评"续评闭环：定位未评大题、已评分数保留', async () => {
    await submitPaper();
    fireEvent.click(screen.getByRole('button', { name: '满分' })); // 评 41 → 13
    fireEvent.click(screen.getByRole('button', { name: '下一题' })); // → 42（导航即保存）
    await screen.findByText(/自评进度 2\/2/);
    fireEvent.click(screen.getByRole('button', { name: /稍后再评/ }));

    // 历史页出现未完成记录，主观分只含已评部分
    await screen.findByText('自评未完成');
    const saved = await readSingleResult();
    expect(saved.subjectiveScore).toBe(13);
    expect(saved.details.find(d => d.questionNo === 42)?.selfScore).toBeUndefined();

    // 续评：定位第一道未评大题（42），已评的 41 分数保留
    fireEvent.click(screen.getByRole('button', { name: /继续自评/ }));
    await screen.findByText(/自评进度 2\/2/);
    expect(screen.getByText(/第\s*42\s*题\s*·\s*满分\s*10/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '满分' })); // 42 → 10
    fireEvent.click(screen.getByRole('button', { name: '完成自评' }));

    await vi.waitFor(async () => {
      const rec = await readSingleResult();
      expect(rec.selfGradingComplete).toBe(true);
      expect(rec.subjectiveScore).toBe(23);
    });
  });

  it('续评加载失败时 toast 提示且停留在历史页（回归：无 catch 的 unhandled rejection）', async () => {
    await submitPaper();
    fireEvent.click(screen.getByRole('button', { name: /稍后再评/ }));
    await screen.findByText('自评未完成');

    mockLoadExamQuestionsById.mockRejectedValueOnce(new Error('chunk 加载失败'));
    fireEvent.click(screen.getByRole('button', { name: /继续自评/ }));

    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith(expect.stringContaining('真题数据加载失败')),
    );
    // 停留在历史页，记录仍可再次续评
    expect(screen.getByRole('button', { name: /继续自评/ })).toBeTruthy();
  });
});
