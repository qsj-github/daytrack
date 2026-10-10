import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useScoringStore, computeCacheId } from '@/store/useScoringStore';
import { db } from '@/lib/db';
import type { PracticeQuestion, AppSettings } from '@/types';

const { mockToast } = vi.hoisted(() => ({
  mockToast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
}));

vi.mock('react-hot-toast', () => ({ default: mockToast, __esModule: true }));

vi.mock('@/services/api', () => ({
  api: {
    scoreEssay: vi.fn(),
  },
}));

const { api } = await import('@/services/api');

const mockQuestion: PracticeQuestion = {
  id: 'q-essay-1',
  type: 'essay',
  question: '(1) 思路 (2) 代码',
  answer: '参考答案',
  source: 'exam',
  subject: '408',
  difficulty: 'hard',
  maxScore: 13,
};

const mockScoringResponse = {
  score: 9,
  maxScore: 13,
  subScores: [
    { subId: '1', label: '思路', maxScore: 5, score: 3 },
    { subId: '2', label: '代码', maxScore: 8, score: 6 },
  ],
};

beforeEach(async () => {
  await db.essayScores.clear();
  await db.practiceRecords.clear();
  useScoringStore.setState({ scoring: {}, scoreResults: {} });
  vi.clearAllMocks();
});

describe('useScoringStore', () => {
  it('缓存命中时不调 API', async () => {
    const userAnswer = '我的答案内容足够长';
    const cacheId = await computeCacheId(mockQuestion.id, userAnswer);
    // 预先写入缓存
    await db.essayScores.put({
      id: cacheId,
      questionId: mockQuestion.id,
      userAnswer,
      score: 9,
      maxScore: 13,
      subScores: mockScoringResponse.subScores,
      scoredAt: Date.now(),
      modelVersion: 'test',
    });
    // 预先写入 practiceRecord
    await db.practiceRecords.put({
      id: 'record-1',
      questionId: mockQuestion.id,
      userId: 'u1',
      userAnswer,
      correctAnswer: '参考答案',
      isCorrect: false,
      subject: '408',
      source: 'exam',
      answeredAt: Date.now(),
      reviewedCount: 0,
    });

    await useScoringStore.getState().scoreEssay(mockQuestion, userAnswer, 'record-1');

    expect(api.scoreEssay).not.toHaveBeenCalled();
    const record = await db.practiceRecords.get('record-1');
    expect(record?.score).toBe(9);
    expect(record?.isCorrect).toBe(true); // 9/13 ≈ 0.69 ≥ 0.6
  });

  it('缓存未命中时调 API 并写缓存 + 更新 record', async () => {
    vi.mocked(api.scoreEssay).mockResolvedValue(mockScoringResponse);
    await db.practiceRecords.put({
      id: 'record-2',
      questionId: mockQuestion.id,
      userId: 'u1',
      userAnswer: '我的答案',
      correctAnswer: '参考答案',
      isCorrect: false,
      subject: '408',
      source: 'exam',
      answeredAt: Date.now(),
      reviewedCount: 0,
    });

    await useScoringStore.getState().scoreEssay(mockQuestion, '我的答案', 'record-2');

    expect(api.scoreEssay).toHaveBeenCalledWith(expect.objectContaining({
      questionId: mockQuestion.id,
      userAnswer: '我的答案',
      maxScore: 13,
    }));

    const record = await db.practiceRecords.get('record-2');
    expect(record?.score).toBe(9);
    expect(record?.maxScore).toBe(13);
    expect(record?.scoreRate).toBeCloseTo(9 / 13, 2);
    expect(record?.isCorrect).toBe(true);
    expect(record?.subScores).toHaveLength(2);

    // 缓存被写入
    const cacheId = await computeCacheId(mockQuestion.id, '我的答案');
    const cached = await db.essayScores.get(cacheId);
    expect(cached?.score).toBe(9);
  });

  it('得分率 < 0.6 时 isCorrect 为 false', async () => {
    vi.mocked(api.scoreEssay).mockResolvedValue({
      score: 5,
      maxScore: 13,
      subScores: [{ subId: '1', label: '整题', maxScore: 13, score: 5 }],
    });
    await db.practiceRecords.put({
      id: 'record-low',
      questionId: mockQuestion.id,
      userId: 'u1',
      userAnswer: '差答案',
      correctAnswer: '参考',
      isCorrect: false,
      subject: '408',
      source: 'exam',
      answeredAt: Date.now(),
      reviewedCount: 0,
    });

    await useScoringStore.getState().scoreEssay(mockQuestion, '差答案', 'record-low');

    const record = await db.practiceRecords.get('record-low');
    expect(record?.scoreRate).toBeLessThan(0.6);
    expect(record?.isCorrect).toBe(false);
  });

  it('MockExam 冷启动主观题（sm2EfFactor=undefined）评分判错后触发 processWrongAnswer 回写', async () => {
    vi.mocked(api.scoreEssay).mockResolvedValue({
      score: 3,
      maxScore: 10,
      subScores: [{ subId: '1', label: '整题', maxScore: 10, score: 3 }],
    });

    const { useWrongNoteStore } = await import('@/store/useWrongNoteStore');
    const { useSettingsStore } = await import('@/store/useSettingsStore');
    useSettingsStore.setState({ settings: { id: 'main' } as AppSettings, isLoading: false });

    const processWrongAnswerSpy = vi.spyOn(useWrongNoteStore.getState(), 'processWrongAnswer').mockResolvedValue(true);

    await db.practiceRecords.put({
      id: 'record-mock-subj',
      questionId: mockQuestion.id,
      userId: 'u1',
      userAnswer: '很差的答案',
      correctAnswer: '参考答案',
      isCorrect: false,
      subject: '408',
      source: 'exam' as const,
      answeredAt: Date.now(),
      reviewedCount: 0,
      sm2EfFactor: undefined,
      sm2Interval: undefined,
      sm2Repetitions: 0,
      sm2LastQuality: undefined,
      nextReviewAt: undefined,
    });

    await useScoringStore.getState().scoreEssay(mockQuestion, '很差的答案', 'record-mock-subj');

    const record = await db.practiceRecords.get('record-mock-subj');
    expect(record?.isCorrect).toBe(false);
    expect(record?.sm2EfFactor).toBeDefined();
    expect(record?.sm2Interval).toBeDefined();
    expect(record?.nextReviewAt).toBeDefined();
    expect(record?.scoreRate).toBeCloseTo(0.3, 1);

    expect(processWrongAnswerSpy).toHaveBeenCalled();
    processWrongAnswerSpy.mockRestore();
  });

  it('评分基于同用户历史记录的 SM-2 进度递增（bug fix: getUserId 恒返回 local-user 导致进度每次被重置）', async () => {
    const { useAuthStore } = await import('@/store/useAuthStore');
    useAuthStore.setState({
      currentUser: {
        id: 'u1', username: 'u1', passwordHash: '', role: 'user',
        nickname: 'u1', avatar: '📚', createdAt: Date.now(),
      },
    });

    try {
      vi.mocked(api.scoreEssay).mockResolvedValue(mockScoringResponse); // 9/13 → quality 3

      // 预置同用户的历史评分记录（已复习 3 轮的 SM-2 进度）
      await db.practiceRecords.put({
        id: 'record-prior',
        questionId: mockQuestion.id,
        userId: 'u1',
        userAnswer: '旧答案',
        correctAnswer: '参考答案',
        isCorrect: true,
        subject: '408',
        source: 'exam',
        answeredAt: Date.now() - 2 * 24 * 3600 * 1000,
        reviewedCount: 3,
        sm2EfFactor: 2.6,
        sm2Interval: 10,
        sm2Repetitions: 3,
        sm2LastQuality: 4,
        nextReviewAt: Date.now() + 5 * 24 * 3600 * 1000,
        lastReviewedAt: Date.now() - 24 * 3600 * 1000,
      });

      await db.practiceRecords.put({
        id: 'record-sm2',
        questionId: mockQuestion.id,
        userId: 'u1',
        userAnswer: '我的答案',
        correctAnswer: '参考答案',
        isCorrect: false,
        subject: '408',
        source: 'exam',
        answeredAt: Date.now(),
        reviewedCount: 0,
      });

      await useScoringStore.getState().scoreEssay(mockQuestion, '我的答案', 'record-sm2');

      const record = await db.practiceRecords.get('record-sm2');
      // 修复前：getUserId() 解析 localStorage persist 格式错误恒返回 'local-user'，
      // priorSM2List 永远为空 → currentSM2=null → repetitions 每次从 1 重新开始
      expect(record?.sm2Repetitions).toBe(4);
      // EF 按公式演进：2.6 + (0.1 - 2*(0.08+2*0.02)) = 2.46（quality=3）
      expect(record?.sm2EfFactor).toBe(2.46);
    } finally {
      useAuthStore.setState({ currentUser: null });
    }
  });

  it('评分 429 时直出后端 detail（含重置时间），不叠加"请稍后重试"', async () => {
    vi.mocked(api.scoreEssay).mockRejectedValue(
      Object.assign(new Error('今日评分次数已用尽，将于 14:00 重置'), { status: 429 }),
    );

    await useScoringStore.getState().scoreEssay(mockQuestion, '答案', 'record-429');

    expect(mockToast.error).toHaveBeenCalledWith('今日评分次数已用尽，将于 14:00 重置');
  });

  it('评分普通失败时保留通用文案（含"请稍后重试"）', async () => {
    vi.mocked(api.scoreEssay).mockRejectedValue(new Error('网络超时'));

    await useScoringStore.getState().scoreEssay(mockQuestion, '答案', 'record-net');

    expect(mockToast.error).toHaveBeenCalledWith('评分失败：网络超时，请稍后重试');
  });
});
