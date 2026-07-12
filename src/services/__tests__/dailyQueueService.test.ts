import { describe, it, expect } from 'vitest';
import {
  resolveExamPhase,
  buildDailyQueue,
  type QueueItem,
  type QueueSource,
} from '../dailyQueueService';

function makeItem(id: string, source: QueueSource, priority: number = 0): QueueItem {
  return {
    id,
    source,
    priority,
    difficulty: 'medium' as const,
    examFreq: 1,
    dueForReview: source === 'due',
    isWeak: source === 'weak',
    isMastered: source === 'warmup',
  };
}

describe('dailyQueueService 每日智能推题队列', () => {

  describe('resolveExamPhase 考试阶段配比', () => {
    it('距考试≥30天 → NORMAL(20题, 40/35/25)', () => {
      const phase = resolveExamPhase(60);
      expect(phase.totalQuestions).toBe(20);
      expect(phase.dueRatio).toBeCloseTo(0.4, 5);
      expect(phase.weakRatio).toBeCloseTo(0.35, 5);
      expect(phase.warmupRatio).toBeCloseTo(0.25, 5);
    });

    it('距考试15天(7-30天) → STRENGTHEN(20题, 35/45/20)', () => {
      const phase = resolveExamPhase(15);
      expect(phase.totalQuestions).toBe(20);
      expect(phase.weakRatio).toBeCloseTo(0.45, 5);
    });

    it('距考试5天(3-7天) → SPRINT(15题, 60/30/10)', () => {
      const phase = resolveExamPhase(5);
      expect(phase.totalQuestions).toBe(15);
      expect(phase.dueRatio).toBeCloseTo(0.6, 5);
    });

    it('距考试2天(<3天) → CRAM(10题, 100/0/0)', () => {
      const phase = resolveExamPhase(2);
      expect(phase.totalQuestions).toBe(10);
      expect(phase.dueRatio).toBeCloseTo(1.0, 5);
      expect(phase.weakRatio).toBe(0);
      expect(phase.warmupRatio).toBe(0);
    });

    it('距考试0天(当天考试) → CRAM', () => {
      const phase = resolveExamPhase(0);
      expect(phase.totalQuestions).toBe(10);
      expect(phase.dueRatio).toBe(1.0);
    });

    it('未设置考试日(null) → NORMAL', () => {
      const phase = resolveExamPhase(null);
      expect(phase.totalQuestions).toBe(20);
    });
  });

  describe('buildDailyQueue 按配比组装队列', () => {
    it('正常阶段(20题, 40/35/25)：从三个来源取题', () => {
      const due = Array.from({ length: 20 }, (_, i) => makeItem(`d${i}`, 'due'));
      const weak = Array.from({ length: 20 }, (_, i) => makeItem(`w${i}`, 'weak'));
      const warm = Array.from({ length: 20 }, (_, i) => makeItem(`m${i}`, 'warmup'));
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: weak,
        warmupQuestions: warm,
        examDday: 60,
      });
      expect(queue).toHaveLength(20);
      const dueCount = queue.filter(q => q.source === 'due').length;
      const weakCount = queue.filter(q => q.source === 'weak').length;
      const warmCount = queue.filter(q => q.source === 'warmup').length;
      expect(dueCount).toBe(8);
      expect(weakCount).toBe(7);
      expect(warmCount).toBe(5);
    });

    it('冲刺阶段(<3天)：只取到期题', () => {
      const due = Array.from({ length: 20 }, (_, i) => makeItem(`d${i}`, 'due'));
      const weak = Array.from({ length: 20 }, (_, i) => makeItem(`w${i}`, 'weak'));
      const warm = Array.from({ length: 20 }, (_, i) => makeItem(`m${i}`, 'warmup'));
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: weak,
        warmupQuestions: warm,
        examDday: 1,
      });
      expect(queue.length).toBeLessThanOrEqual(10);
      expect(queue.every(q => q.source === 'due')).toBe(true);
    });

    it('某类题不足时自动回填到其他类别（不卡死）', () => {
      const due = Array.from({ length: 2 }, (_, i) => makeItem(`d${i}`, 'due'));
      const weak = Array.from({ length: 20 }, (_, i) => makeItem(`w${i}`, 'weak'));
      const warm = Array.from({ length: 20 }, (_, i) => makeItem(`m${i}`, 'warmup'));
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: weak,
        warmupQuestions: warm,
        examDday: null,
      });
      expect(queue).toHaveLength(20);
      const ids = new Set(queue.map(q => q.id));
      expect(ids.size).toBe(20);
    });

    it('所有题库都不足20题时取可用全部题目', () => {
      const due = Array.from({ length: 3 }, (_, i) => makeItem(`d${i}`, 'due'));
      const weak = Array.from({ length: 4 }, (_, i) => makeItem(`w${i}`, 'weak'));
      const warm = Array.from({ length: 2 }, (_, i) => makeItem(`m${i}`, 'warmup'));
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: weak,
        warmupQuestions: warm,
        examDday: null,
      });
      expect(queue).toHaveLength(9);
    });

    it('到期题在队列中按到期紧迫度排序（超期最久优先）', () => {
      const due: QueueItem[] = [
        { ...makeItem('d1', 'due'), priority: 1, overdueDays: 1 },
        { ...makeItem('d2', 'due'), priority: 2, overdueDays: 5 },
        { ...makeItem('d3', 'due'), priority: 3, overdueDays: 2 },
      ];
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: [],
        warmupQuestions: [],
        examDday: null,
      });
      expect(queue[0]?.id).toBe('d2');
    });

    it('空题库返回空数组', () => {
      const queue = buildDailyQueue({
        dueQuestions: [],
        weakQuestions: [],
        warmupQuestions: [],
        examDday: null,
      });
      expect(queue).toHaveLength(0);
    });

    it('同一题目不会重复出现在队列中(去重)', () => {
      const shared = makeItem('dup', 'due');
      const due = [shared, makeItem('d1', 'due')];
      const weak = [{ ...shared, source: 'weak' as QueueSource } as QueueItem, makeItem('w1', 'weak')];
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: weak,
        warmupQuestions: [],
        examDday: null,
      });
      const ids = queue.map(q => q.id);
      expect(ids.filter(id => id === 'dup')).toHaveLength(1);
    });
  });

  describe('CRAM阶段(dday<3)：只练到期题，不回填弱题/保温题', () => {
    it('到期题不足10道时不回填非到期题，队列长度=到期题数量', () => {
      const due = [makeItem('d1', 'due'), makeItem('d2', 'due'), makeItem('d3', 'due')];
      const weak = Array.from({ length: 10 }, (_, i) => makeItem(`w${i}`, 'weak'));
      const warm = Array.from({ length: 10 }, (_, i) => makeItem(`wm${i}`, 'warmup'));
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: weak,
        warmupQuestions: warm,
        examDday: 1,
      });
      expect(queue).toHaveLength(3);
      expect(queue.every(q => q.source === 'due')).toBe(true);
    });

    it('到期题≥10道时只取前10道到期题', () => {
      const due = Array.from({ length: 15 }, (_, i) => makeItem(`d${i}`, 'due', 15 - i));
      const weak = Array.from({ length: 10 }, (_, i) => makeItem(`w${i}`, 'weak'));
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: weak,
        warmupQuestions: [],
        examDday: 2,
      });
      expect(queue).toHaveLength(10);
      expect(queue.every(q => q.source === 'due')).toBe(true);
    });
  });

  describe('NaN防御', () => {
    it('resolveExamPhase(NaN)返回NORMAL而非CRAM', () => {
      const phase = resolveExamPhase(NaN);
      expect(phase.totalQuestions).toBe(20);
    });

    it('examDday为NaN时按NORMAL阶段处理，不崩溃', () => {
      const due = [makeItem('d1', 'due')];
      const queue = buildDailyQueue({
        dueQuestions: due,
        weakQuestions: [],
        warmupQuestions: [],
        examDday: NaN,
      });
      expect(queue).toHaveLength(1);
    });
  });
});
