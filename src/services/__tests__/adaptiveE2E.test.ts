import { describe, it, expect } from 'vitest';
import { calculateQFactors } from '../qFactorService';
import { adjustInterval } from '../intervalService';
import { decayAbility, estimateAbility } from '../difficultyService';
import { evaluateWeaknessPlan, type AdaptiveWeaknessPlan } from '../weaknessPlanService';
import { resolveExamPhase, buildDailyQueue, type QueueItem } from '../dailyQueueService';
import { calculateEF, calculateNextReview, type SM2Progress } from '../sm2Service';

const DAY = 24 * 60 * 60 * 1000;

describe('端到端算法链路仿真', () => {

  describe('1. 答题→q值→SM-2 EF→间隔→考期压缩 完整链路', () => {

    it('全对快速答题场景：EF上升、间隔增长、q值正向', () => {
      let progress: SM2Progress | null = null;
      const qFactors = calculateQFactors({
        isCorrect: true,
        responseTimeMs: 8000,
        optionChangeCount: 0,
        firstOption: 'A',
        correctAnswer: 'A',
        errorGene: undefined,
        consecutiveCorrectOnNode: 3,
        examDday: 60,
        isColdStart: false,
      });

      expect(qFactors.qFinal).toBeGreaterThan(4);
      expect(qFactors.qFinal).toBeLessThanOrEqual(5);

      const q = Math.round(qFactors.qFinal) as 0 | 1 | 2 | 3 | 4 | 5;
      progress = calculateNextReview(null, 'q1', q);
      expect(progress.efFactor).toBeGreaterThanOrEqual(2.5);
      expect(progress.interval).toBe(1);
    });

    it('答错+概念误解场景：q值极低→EF大幅下降→间隔被考期+错因双重压缩', () => {
      const qFactors = calculateQFactors({
        isCorrect: false,
        responseTimeMs: 45000,
        optionChangeCount: 2,
        firstOption: 'B',
        correctAnswer: 'A',
        errorGene: 'concept-misunderstood',
        consecutiveCorrectOnNode: 0,
        examDday: 5,
        isColdStart: false,
      });

      expect(qFactors.qFinal).toBeLessThanOrEqual(1);

      const q = Math.max(0, Math.min(5, Math.round(qFactors.qFinal))) as 0 | 1 | 2 | 3 | 4 | 5;
      const progress = calculateNextReview(null, 'q2', q);
      const efDrop = 2.5 - progress.efFactor;
      expect(efDrop).toBeGreaterThan(0.3);

      const adjusted = adjustInterval({
        sm2IntervalDays: progress.interval,
        isCorrect: false,
        examDday: 5,
        errorGene: 'concept-misunderstood',
        isColdStart: false,
      });

      expect(adjusted.finalIntervalDays).toBeLessThanOrEqual(1);
      expect(adjusted.finalIntervalDays).toBeGreaterThanOrEqual(0.5);
    });

    it('q=0时EF不会降到1.3以下（SM-2保底），不会崩溃', () => {
      const ef = calculateEF(2.5, 0);
      expect(ef).toBeGreaterThanOrEqual(1.3);
      expect(Number.isFinite(ef)).toBe(true);
    });
  });

  describe('2. 能力估计(EWMA)长时间未练习的衰减验证', () => {

    it('连续答对hard题后θ应上升到较高水平', () => {
      const t0 = 1_000_000;
      const records = [];
      for (let i = 0; i < 10; i++) {
        records.push({
          difficulty: 'hard' as const,
          isCorrect: true,
          answeredAt: t0 + i * DAY,
        });
      }
      const result = estimateAbility({ nodeId: 'k1', records, now: t0 + 10 * DAY });
      expect(result.theta).toBeGreaterThan(1.5);
    });

    it('最后一次答题后过了很久（30天），θ应向均值1.0显著衰减', () => {
      const t0 = 1_000_000;
      const records = [];
      for (let i = 0; i < 10; i++) {
        records.push({
          difficulty: 'hard' as const,
          isCorrect: true,
          answeredAt: t0 + i * DAY,
        });
      }
      const thetaAtLastAnswer = estimateAbility({
        nodeId: 'k1', records, now: t0 + 10 * DAY,
      }).theta;

      const theta30DaysLater = estimateAbility({
        nodeId: 'k1', records, now: t0 + 40 * DAY,
      }).theta;

      expect(theta30DaysLater).toBeLessThan(thetaAtLastAnswer);
    });

    it('decayAbility与estimateAbility的最终衰减一致（无双重衰减）', () => {
      const t0 = 1_000_000;
      const records = [];
      for (let i = 0; i < 10; i++) {
        records.push({
          difficulty: 'hard' as const,
          isCorrect: true,
          answeredAt: t0 + i * DAY,
        });
      }

      const t1 = t0 + 10 * DAY;
      const t2 = t1 + 30 * DAY;

      const estAtT1 = estimateAbility({ nodeId: 'k1', records, now: t1 });
      const thetaViaDecay = decayAbility(estAtT1, t2);
      const estAtT2 = estimateAbility({ nodeId: 'k1', records, now: t2 });

      expect(estAtT1.updatedAt).toBe(t1);
      expect(estAtT2.updatedAt).toBe(t2);
      expect(Math.abs(thetaViaDecay - estAtT2.theta)).toBeLessThan(0.01);
    });
  });

  describe('3. 弱项计划状态机完整生命周期', () => {

    it('3次连续错→触发identified→2次连续对→consolidating→2次对→graduated', () => {
      const DAY_MS = 24 * 60 * 60 * 1000;
      let now = 1_000_000;
      let plan: AdaptiveWeaknessPlan | null = null;
      let consecutiveWrong = 0;

      for (let i = 0; i < 3; i++) {
        consecutiveWrong++;
        plan = evaluateWeaknessPlan({
          nodeId: 'k1',
          existingPlan: plan,
          isCorrect: false,
          consecutiveWrongOnNode: consecutiveWrong,
          mastery: 0.2,
          totalHistoryCount: 10 + i,
          lastGraduatedAt: null,
          now,
        });
        now += DAY_MS;
      }

      expect(plan).not.toBeNull();
      expect(plan!.stage).toBe('identified');

      for (let i = 0; i < 2; i++) {
        consecutiveWrong = 0;
        plan = evaluateWeaknessPlan({
          nodeId: 'k1',
          existingPlan: plan,
          isCorrect: true,
          consecutiveWrongOnNode: 0,
          mastery: 0.5 + i * 0.1,
          totalHistoryCount: 15,
          lastGraduatedAt: null,
          now,
        });
        now += DAY_MS;
      }

      expect(plan).not.toBeNull();
      expect(plan!.stage).toBe('consolidating');

      for (let i = 0; i < 2; i++) {
        plan = evaluateWeaknessPlan({
          nodeId: 'k1',
          existingPlan: plan,
          isCorrect: true,
          consecutiveWrongOnNode: 0,
          mastery: 0.7,
          totalHistoryCount: 17,
          lastGraduatedAt: null,
          now,
        });
        now += DAY_MS;
      }

      expect(plan).not.toBeNull();
      expect(plan!.stage).toBe('graduated');
    });

    it('consolidating阶段答错（未超时）→回退identified（不会毕业）', () => {
      const DAY_MS = 24 * 60 * 60 * 1000;
      const now = 1_000_000;

      const plan: AdaptiveWeaknessPlan = {
        nodeId: 'k1', stage: 'consolidating', consecutiveCorrect: 1,
        startedAt: now - 2 * DAY_MS, stageEnteredAt: now - Math.floor(DAY_MS * 0.5),
      };

      const result = evaluateWeaknessPlan({
        nodeId: 'k1', existingPlan: plan, isCorrect: false,
        consecutiveWrongOnNode: 1, mastery: 0.3, totalHistoryCount: 20,
        lastGraduatedAt: null, now,
      })!;

      expect(result.stage).toBe('identified');
      expect(result.consecutiveCorrect).toBe(0);
    });
  });

  describe('4. 每日队列在各考试阶段的行为', () => {

    function makeItems(prefix: string, count: number, source: QueueItem['source']): QueueItem[] {
      return Array.from({ length: count }, (_, i) => ({
        id: `${prefix}-${i}`, source, priority: count - i,
        difficulty: 'medium' as const, examFreq: 1,
        dueForReview: source === 'due', isWeak: source === 'weak',
        isMastered: source === 'warmup', overdueDays: source === 'due' ? i : undefined,
      }));
    }

    it('NORMAL阶段(无考试,dday=-1)：配比40/35/25，允许fallback', () => {
      const queue = buildDailyQueue({
        dueQuestions: makeItems('d', 20, 'due'),
        weakQuestions: makeItems('w', 20, 'weak'),
        warmupQuestions: makeItems('wm', 20, 'warmup'),
        examDday: -1,
      });
      expect(queue.length).toBe(20);
      const nDue = queue.filter(q => q.source === 'due').length;
      const nWeak = queue.filter(q => q.source === 'weak').length;
      expect(nDue).toBeGreaterThanOrEqual(7);
      expect(nWeak).toBeGreaterThanOrEqual(6);
    });

    it('CRAM阶段(考前1天)：只有到期题，总数不超过到期题数', () => {
      const queue = buildDailyQueue({
        dueQuestions: makeItems('d', 5, 'due'),
        weakQuestions: makeItems('w', 20, 'weak'),
        warmupQuestions: makeItems('wm', 20, 'warmup'),
        examDday: 1,
      });
      expect(queue.length).toBe(5);
      expect(queue.every(q => q.source === 'due')).toBe(true);
    });

    it('resolveExamPhase边界：dday=30→NORMAL, dday=7→STRENGTHEN, dday=6→SPRINT, dday=2→CRAM', () => {
      expect(resolveExamPhase(30).totalQuestions).toBe(20);
      expect(resolveExamPhase(7).totalQuestions).toBe(20);
      expect(resolveExamPhase(6).totalQuestions).toBe(15);
      expect(resolveExamPhase(3).totalQuestions).toBe(15);
      expect(resolveExamPhase(2).totalQuestions).toBe(10);
      expect(resolveExamPhase(null).totalQuestions).toBe(20);
      expect(resolveExamPhase(-1).totalQuestions).toBe(20);
    });
  });

  describe('5. 时间复杂度分析验证', () => {

    it('calculateQFactors: O(1)常数时间', () => {
      const start = performance.now();
      for (let i = 0; i < 100_000; i++) {
        calculateQFactors({
          isCorrect: true, responseTimeMs: 20000, optionChangeCount: 0,
          firstOption: 'A', correctAnswer: 'A', consecutiveCorrectOnNode: 2,
          examDday: 10, isColdStart: false,
        });
      }
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(1000);
    });

    it('adjustInterval: O(1)常数时间（tiers线性扫描但只有6档）', () => {
      const start = performance.now();
      for (let i = 0; i < 100_000; i++) {
        adjustInterval({
          sm2IntervalDays: 10, isCorrect: true, examDday: 20, isColdStart: false,
        });
      }
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(1000);
    });

    it('estimateAbility: O(n log n) 因排序，n=1000可接受', () => {
      const records = Array.from({ length: 1000 }, (_, i) => ({
        difficulty: (['easy', 'medium', 'hard'] as const)[i % 3]!,
        isCorrect: i % 2 === 0,
        answeredAt: 1_000_000 + i * DAY,
      }));
      const start = performance.now();
      const result = estimateAbility({ nodeId: 'k1', records, now: 1_000_000 + 1000 * DAY });
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(500);
      expect(Number.isFinite(result.theta)).toBe(true);
    });

    it('buildDailyQueue: O(m log m) 因排序，m=1000可接受', () => {
      const mk = (src: QueueItem['source'], n: number) =>
        Array.from({ length: n }, (_, i) => ({
          id: `${src}-${i}`, source: src, priority: Math.random(),
          difficulty: 'medium' as const, examFreq: 1,
          dueForReview: src === 'due', isWeak: src === 'weak',
          isMastered: src === 'warmup',
        }));
      const start = performance.now();
      const queue = buildDailyQueue({
        dueQuestions: mk('due', 500),
        weakQuestions: mk('weak', 300),
        warmupQuestions: mk('warmup', 200),
        examDday: 60,
      });
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(500);
      expect(queue.length).toBeGreaterThan(0);
    });
  });

  describe('6. q值与SM-2 quality的映射边界验证', () => {

    it('qFinal范围[0,5]恰好对应SM-2 quality范围[0,5]', () => {
      const allCases = [
        { isCorrect: true, rt: 5000, changes: 0, first: 'A', correct: 'A', streak: 5, dday: 0 },
        { isCorrect: true, rt: 60000, changes: 3, first: 'B', correct: 'A', streak: 0, dday: 60 },
        { isCorrect: false, rt: 60000, changes: 0, first: 'A', correct: 'B', streak: 0, dday: -1 },
        { isCorrect: false, rt: 5000, changes: 2, first: 'C', correct: 'A', streak: 0, dday: 1 },
      ];
      for (const c of allCases) {
        const r = calculateQFactors({
          isCorrect: c.isCorrect, responseTimeMs: c.rt, optionChangeCount: c.changes,
          firstOption: c.first, correctAnswer: c.correct, errorGene: 'concept-misunderstood',
          consecutiveCorrectOnNode: c.streak, examDday: c.dday, isColdStart: false,
        });
        expect(r.qFinal).toBeGreaterThanOrEqual(0);
        expect(r.qFinal).toBeLessThanOrEqual(5);
      }
    });

    it('答对满分场景(speed+stability+confidence+dday)：qFinal应该接近5', () => {
      const r = calculateQFactors({
        isCorrect: true, responseTimeMs: 1000, optionChangeCount: 0,
        firstOption: 'A', correctAnswer: 'A', errorGene: undefined,
        consecutiveCorrectOnNode: 5, examDday: 0, isColdStart: false,
      });
      expect(r.qFinal).toBeGreaterThan(4.5);
    });
  });
});
