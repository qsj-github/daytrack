import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { computeAdaptiveReview, getCurrentExamDday, type AdaptiveReviewContext } from '../adaptiveReviewService';
import type { SM2Progress } from '@/types';

const DAY_MS = 24 * 60 * 60 * 1000;

function baseCtx(overrides: Partial<AdaptiveReviewContext> = {}): AdaptiveReviewContext {
  return {
    questionId: 'q-001',
    subject: 'os',
    nodeId: 'node-1',
    isCorrect: true,
    userAnswer: 'A',
    correctAnswer: 'A',
    now: Date.now(),
    priorSM2: null,
    consecutiveCorrectOnNode: 0,
    totalHistoryOnNode: 0,
    examDday: -1,
    signals: {
      responseTimeMs: 15000,
      optionChangeCount: 0,
      hesitationTimeMs: 2000,
      firstOption: 'A',
    },
    ...overrides,
  };
}

describe('adaptiveReviewService.computeAdaptiveReview', () => {

  describe('冷启动（首答）', () => {
    it('快速答对：qFinal应该较高，quality≥4，间隔为1天', () => {
      const ctx = baseCtx({ isCorrect: true });
      const r = computeAdaptiveReview(ctx);
      expect(r.qFinal).toBeGreaterThanOrEqual(3.5);
      expect(r.sm2.lastQuality).toBeGreaterThanOrEqual(4);
      expect(r.sm2.interval).toBe(1);
      expect(r.sm2.repetitions).toBe(1);
      expect(r.sm2.nextReviewAt).toBeGreaterThan(ctx.now);
    });

    it('答错：qFinal较低，quality≤2，冷启动错因压缩后间隔<1天', () => {
      const ctx = baseCtx({ isCorrect: false, userAnswer: 'B' });
      const r = computeAdaptiveReview(ctx);
      expect(r.qFinal).toBeLessThanOrEqual(2.5);
      expect(r.sm2.lastQuality).toBeLessThanOrEqual(2);
      expect(r.sm2.repetitions).toBe(0);
      expect(r.intervalResult.errorCompression).toBe(0.6);
      expect(r.sm2.interval).toBe(0.6);
    });

    it('答错且有concept-misunderstood错因：间隔被压缩', () => {
      const ctx = baseCtx({
        isCorrect: false,
        userAnswer: 'B',
        errorGene: 'concept-misunderstood',
      });
      const r = computeAdaptiveReview(ctx);
      expect(r.intervalResult.errorCompression).toBeLessThan(1);
      expect(r.recordFields.intervalFinal).toBeLessThanOrEqual(1);
    });
  });

  describe('信号质量影响q值', () => {
    it('快速作答且未改选项：q值高于慢速作答', () => {
      const fast = computeAdaptiveReview(baseCtx({
        isCorrect: true,
        signals: { responseTimeMs: 5000, optionChangeCount: 0, hesitationTimeMs: 500, firstOption: 'A' },
      }));
      const slow = computeAdaptiveReview(baseCtx({
        isCorrect: true,
        signals: { responseTimeMs: 60000, optionChangeCount: 3, hesitationTimeMs: 20000, firstOption: 'C' },
      }));
      expect(fast.qFinal).toBeGreaterThan(slow.qFinal);
    });

    it('首次选错后改对：有改选项惩罚，q值低于一次选对', () => {
      const noChange = computeAdaptiveReview(baseCtx({
        isCorrect: true,
        signals: { responseTimeMs: 10000, optionChangeCount: 0, hesitationTimeMs: 1000, firstOption: 'A' },
      }));
      const changed = computeAdaptiveReview(baseCtx({
        isCorrect: true,
        signals: { responseTimeMs: 20000, optionChangeCount: 2, hesitationTimeMs: 8000, firstOption: 'C' },
      }));
      expect(changed.qFinal).toBeLessThan(noChange.qFinal);
    });
  });

  describe('考期紧迫调节间隔', () => {
    it('考期5天答对：urgency乘数<1，间隔被压缩', () => {
      const ctx = baseCtx({ isCorrect: true, examDday: 5 });
      const r = computeAdaptiveReview(ctx);
      expect(r.intervalResult.urgencyMultiplier).toBeLessThan(1);
      expect(r.recordFields.intervalFinal).toBeLessThan(r.recordFields.intervalBase);
    });

    it('无考期答对：urgency=1.0，间隔不变', () => {
      const ctx = baseCtx({ isCorrect: true, examDday: -1 });
      const r = computeAdaptiveReview(ctx);
      expect(r.intervalResult.urgencyMultiplier).toBe(1.0);
    });

    it('考期90+天答对：urgency=1.0，间隔不变', () => {
      const ctx = baseCtx({ isCorrect: true, examDday: 120 });
      const r = computeAdaptiveReview(ctx);
      expect(r.intervalResult.urgencyMultiplier).toBe(1.0);
    });
  });

  describe('SM-2 递进', () => {
    function priorProgress(overrides: Partial<SM2Progress> = {}): SM2Progress {
      return {
        questionId: 'q-001',
        efFactor: 2.5,
        interval: 1,
        repetitions: 1,
        nextReviewAt: Date.now() - DAY_MS,
        lastReviewAt: Date.now() - DAY_MS,
        lastQuality: 4,
        ...overrides,
      };
    }

    it('连续答对第二次：repetitions=2，间隔增长为6天', () => {
      const ctx = baseCtx({
        isCorrect: true,
        priorSM2: priorProgress({ repetitions: 1, interval: 1 }),
        totalHistoryOnNode: 5,
      });
      const r = computeAdaptiveReview(ctx);
      expect(r.sm2.repetitions).toBe(2);
      expect(r.sm2.interval).toBeGreaterThanOrEqual(6);
    });

    it('答对且EF高：间隔比低EF更长', () => {
      const hiEf = computeAdaptiveReview(baseCtx({
        isCorrect: true,
        priorSM2: priorProgress({ efFactor: 2.8, repetitions: 2, interval: 6 }),
        totalHistoryOnNode: 10,
      }));
      const loEf = computeAdaptiveReview(baseCtx({
        isCorrect: true,
        priorSM2: priorProgress({ efFactor: 1.5, repetitions: 2, interval: 6 }),
        totalHistoryOnNode: 10,
      }));
      expect(hiEf.sm2.interval).toBeGreaterThan(loEf.sm2.interval);
    });

    it('答错重置：repetitions归零，SM-2基间隔1天再经错因压缩后<1天', () => {
      const ctx = baseCtx({
        isCorrect: false,
        userAnswer: 'B',
        priorSM2: priorProgress({ efFactor: 2.5, repetitions: 4, interval: 15 }),
        totalHistoryOnNode: 10,
      });
      const r = computeAdaptiveReview(ctx);
      expect(r.sm2.repetitions).toBe(0);
      expect(r.recordFields.intervalBase).toBe(1);
      expect(r.sm2.interval).toBeLessThan(1);
    });
  });

  describe('recordFields 输出完整性', () => {
    it('所有字段均有值，无NaN/undefined', () => {
      const ctx = baseCtx({ isCorrect: true, examDday: 30 });
      const r = computeAdaptiveReview(ctx);
      const f = r.recordFields;
      expect(Number.isFinite(f.sm2EfFactor)).toBe(true);
      expect(Number.isFinite(f.sm2Interval)).toBe(true);
      expect(Number.isFinite(f.sm2Repetitions)).toBe(true);
      expect(Number.isFinite(f.nextReviewAt)).toBe(true);
      expect(Number.isFinite(f.intervalBase)).toBe(true);
      expect(Number.isFinite(f.intervalFinal)).toBe(true);
      expect(Number.isFinite(f.urgencyMultiplier)).toBe(true);
      expect(Number.isFinite(f.errorCompression)).toBe(true);
      expect(Number.isFinite(f.qFactorBreakdown.base)).toBe(true);
      expect(Number.isFinite(f.qFactorBreakdown.speed)).toBe(true);
      expect(Number.isFinite(f.qFactorBreakdown.stability)).toBe(true);
      expect(Number.isFinite(f.qFactorBreakdown.confidence)).toBe(true);
      expect(Number.isFinite(f.qFactorBreakdown.errorPenalty)).toBe(true);
      expect(Number.isFinite(f.qFactorBreakdown.dDayBonus)).toBe(true);
      expect(Number.isFinite(f.qFactorBreakdown.qFinal)).toBe(true);
    });

    it('intervalFinal >= MIN_COMPRESSED_INTERVAL(0.5天)', () => {
      const ctx = baseCtx({
        isCorrect: false,
        userAnswer: 'B',
        errorGene: 'concept-misunderstood',
        examDday: 1,
        priorSM2: {
          questionId: 'q-001',
          efFactor: 2.5,
          interval: 1,
          repetitions: 0,
          nextReviewAt: Date.now(),
          lastReviewAt: Date.now(),
          lastQuality: 1,
        },
        totalHistoryOnNode: 5,
      });
      const r = computeAdaptiveReview(ctx);
      expect(r.recordFields.intervalFinal).toBeGreaterThanOrEqual(0.5);
    });
  });

  describe('节点稳定性影响', () => {
    it('节点连续答对次数多 → 稳定性加分，q值更高', () => {
      const noStreak = computeAdaptiveReview(baseCtx({
        isCorrect: true,
        consecutiveCorrectOnNode: 0,
        totalHistoryOnNode: 1,
      }));
      const streak = computeAdaptiveReview(baseCtx({
        isCorrect: true,
        consecutiveCorrectOnNode: 5,
        totalHistoryOnNode: 20,
      }));
      expect(streak.qFinal).toBeGreaterThanOrEqual(noStreak.qFinal);
    });
  });

  describe('NaN防御', () => {
    it('signals全为undefined时不崩溃，输出合法值', () => {
      const ctx = baseCtx({ isCorrect: true, signals: undefined });
      const r = computeAdaptiveReview(ctx);
      expect(Number.isFinite(r.qFinal)).toBe(true);
      expect(Number.isFinite(r.sm2.interval)).toBe(true);
      expect(r.sm2.interval).toBeGreaterThanOrEqual(0.5);
    });
  });
});

describe('getCurrentExamDday', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  function setPersistedExamDate(examDate: string | number | undefined) {
    localStorage.setItem('daytrack-auth', JSON.stringify({
      state: { currentUser: { id: 'u1', profile: { examDate } } },
      version: 0,
    }));
  }

  it('读取 zustand persist 嵌套路径中的 examDate 字符串（bug fix: 旧实现读 parsed.profile 且只认 number，恒返回 -1）', () => {
    const future = new Date(Date.now() + 30 * DAY_MS);
    const y = future.getFullYear();
    const m = String(future.getMonth() + 1).padStart(2, '0');
    const d = String(future.getDate()).padStart(2, '0');
    setPersistedExamDate(`${y}-${m}-${d}`);

    const dday = getCurrentExamDday();
    // 本地时区解析，因取整/夏令时边界 dday 在 29~31 之间
    expect(dday).toBeGreaterThanOrEqual(29);
    expect(dday).toBeLessThanOrEqual(31);
  });

  it('兼容数字时间戳格式', () => {
    setPersistedExamDate(Date.now() + 15 * DAY_MS);
    const dday = getCurrentExamDday();
    expect(dday).toBeGreaterThanOrEqual(14);
    expect(dday).toBeLessThanOrEqual(15);
  });

  it('未设置考试日期时返回 -1', () => {
    setPersistedExamDate(undefined);
    expect(getCurrentExamDday()).toBe(-1);
  });

  it('localStorage 为空/格式非法时返回 -1', () => {
    expect(getCurrentExamDday()).toBe(-1);
    localStorage.setItem('daytrack-auth', 'not-json');
    expect(getCurrentExamDday()).toBe(-1);
  });
});
