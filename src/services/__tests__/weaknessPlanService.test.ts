import { describe, it, expect } from 'vitest';
import {
  evaluateWeaknessPlan,
  getWeaknessPlansDueForPush,
  type AdaptiveWeaknessPlan,
} from '../weaknessPlanService';
import type { WeaknessPlanStage } from '@/config/adaptiveLearningConfig';

const DAY_MS = 24 * 60 * 60 * 1000;

function makePlan(overrides: Partial<AdaptiveWeaknessPlan>): AdaptiveWeaknessPlan {
  return {
    nodeId: 'n1',
    stage: 'identified' as WeaknessPlanStage,
    consecutiveCorrect: 0,
    startedAt: Date.now(),
    stageEnteredAt: Date.now(),
    ...overrides,
  };
}

describe('weaknessPlanService 弱项补强状态机', () => {

  describe('触发逻辑（无现有计划时）', () => {
    it('连续错<3次不触发计划', () => {
      const now = Date.now();
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: null,
        isCorrect: false,
        consecutiveWrongOnNode: 2,
        mastery: 0.3,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result).toBeNull();
    });

    it('连续错≥3次且非冷启动 → 生成identified计划', () => {
      const now = Date.now();
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: null,
        isCorrect: false,
        consecutiveWrongOnNode: 3,
        mastery: 0.2,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result).not.toBeNull();
      expect(result?.stage).toBe('identified');
      expect(result?.consecutiveCorrect).toBe(0);
    });

    it('冷启动(历史<3次)不触发', () => {
      const now = Date.now();
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: null,
        isCorrect: false,
        consecutiveWrongOnNode: 3,
        mastery: 0.2,
        totalHistoryCount: 2,
        lastGraduatedAt: null,
        now,
      });
      expect(result).toBeNull();
    });

    it('毕业冷却期内不重新触发', () => {
      const now = Date.now();
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: null,
        isCorrect: false,
        consecutiveWrongOnNode: 5,
        mastery: 0.2,
        totalHistoryCount: 10,
        lastGraduatedAt: now - 5 * DAY_MS,
        now,
      });
      expect(result).toBeNull();
    });

    it('毕业冷却期过了可重新触发', () => {
      const now = Date.now();
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: null,
        isCorrect: false,
        consecutiveWrongOnNode: 3,
        mastery: 0.2,
        totalHistoryCount: 10,
        lastGraduatedAt: now - 15 * DAY_MS,
        now,
      });
      expect(result).not.toBeNull();
      expect(result?.stage).toBe('identified');
    });

    it('答对时不创建新计划', () => {
      const now = Date.now();
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: null,
        isCorrect: true,
        consecutiveWrongOnNode: 0,
        mastery: 0.5,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result).toBeNull();
    });
  });

  describe('identified阶段流转', () => {
    it('答错：重置连续正确计数，保持identified', () => {
      const now = Date.now();
      const plan = makePlan({ stage: 'identified', consecutiveCorrect: 1 });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: false,
        consecutiveWrongOnNode: 1,
        mastery: 0.3,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('identified');
      expect(result?.consecutiveCorrect).toBe(0);
    });

    it('答对未达阈值：累加连续正确，保持identified', () => {
      const now = Date.now();
      const plan = makePlan({ stage: 'identified', consecutiveCorrect: 0 });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: true,
        consecutiveWrongOnNode: 0,
        mastery: 0.3,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('identified');
      expect(result?.consecutiveCorrect).toBe(1);
    });

    it('连续正确≥2(IDENTIFIED_EXIT_CORRECT) → 进入consolidating', () => {
      const now = Date.now();
      const plan = makePlan({ stage: 'identified', consecutiveCorrect: 1 });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: true,
        consecutiveWrongOnNode: 0,
        mastery: 0.4,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('consolidating');
      expect(result?.consecutiveCorrect).toBe(0);
    });

    it('掌握度≥0.6：即使连续正确不够也进入consolidating', () => {
      const now = Date.now();
      const plan = makePlan({ stage: 'identified', consecutiveCorrect: 0 });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: true,
        consecutiveWrongOnNode: 0,
        mastery: 0.7,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('consolidating');
    });

    it('超过7天(IDENTIFIED_DURATION_DAYS)仍未通过 → 超时也进入consolidating(防止死循环)', () => {
      const now = Date.now();
      const plan = makePlan({
        stage: 'identified',
        consecutiveCorrect: 0,
        startedAt: now - 8 * DAY_MS,
        stageEnteredAt: now - 8 * DAY_MS,
      });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: false,
        consecutiveWrongOnNode: 1,
        mastery: 0.3,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('consolidating');
    });
  });

  describe('consolidating阶段流转', () => {
    it('答对累计，但不到毕业阈值保持consolidating', () => {
      const now = Date.now();
      const plan = makePlan({ stage: 'consolidating', consecutiveCorrect: 0 });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: true,
        consecutiveWrongOnNode: 0,
        mastery: 0.7,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('consolidating');
      expect(result?.consecutiveCorrect).toBe(1);
    });

    it('连续正确≥2 → 毕业graduated', () => {
      const now = Date.now();
      const plan = makePlan({ stage: 'consolidating', consecutiveCorrect: 1 });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: true,
        consecutiveWrongOnNode: 0,
        mastery: 0.8,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('graduated');
    });

    it('任一错误 → 回退到identified重新强化', () => {
      const now = Date.now();
      const plan = makePlan({ stage: 'consolidating', consecutiveCorrect: 1 });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: false,
        consecutiveWrongOnNode: 1,
        mastery: 0.5,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('identified');
      expect(result?.consecutiveCorrect).toBe(0);
    });

    it('巩固期超时(>2天)未通过也强制毕业(防止永久卡)', () => {
      const now = Date.now();
      const plan = makePlan({
        stage: 'consolidating',
        consecutiveCorrect: 0,
        startedAt: now - 10 * DAY_MS,
        stageEnteredAt: now - 3 * DAY_MS,
      });
      const result = evaluateWeaknessPlan({
        nodeId: 'n1',
        existingPlan: plan,
        isCorrect: false,
        consecutiveWrongOnNode: 1,
        mastery: 0.5,
        totalHistoryCount: 5,
        lastGraduatedAt: null,
        now,
      });
      expect(result?.stage).toBe('graduated');
    });
  });

  describe('getWeaknessPlansDueForPush 推送时机', () => {
    it('identified阶段7天内每日推送', () => {
      const now = Date.now();
      const plan = makePlan({
        stage: 'identified',
        stageEnteredAt: now - 2 * DAY_MS,
      });
      const due = getWeaknessPlansDueForPush([plan], now);
      expect(due).toHaveLength(1);
      expect(due[0]!.nodeId).toBe('n1');
    });

    it('consolidating阶段2天内每日推送', () => {
      const now = Date.now();
      const plan = makePlan({
        stage: 'consolidating',
        stageEnteredAt: now - 1 * DAY_MS,
      });
      const due = getWeaknessPlansDueForPush([plan], now);
      expect(due).toHaveLength(1);
    });

    it('graduated阶段不再推送', () => {
      const now = Date.now();
      const plan = makePlan({
        stage: 'graduated',
        stageEnteredAt: now,
      });
      const due = getWeaknessPlansDueForPush([plan], now);
      expect(due).toHaveLength(0);
    });
  });

  describe('NaN防御：脏数据不导致状态机异常', () => {
    it('consecutiveWrongOnNode为NaN时视为0，不会误触发计划', () => {
      const now = Date.now();
      const result = evaluateWeaknessPlan({
        nodeId: 'k1',
        existingPlan: null,
        isCorrect: false,
        consecutiveWrongOnNode: NaN,
        mastery: 0.3,
        totalHistoryCount: 10,
        lastGraduatedAt: null,
        now,
      });
      expect(result).toBeNull();
    });

    it('existingPlan.consecutiveCorrect为NaN时重置为0，不阻断状态机', () => {
      const now = Date.now();
      const corruptPlan = makePlan({
        stage: 'identified',
        consecutiveCorrect: NaN,
        stageEnteredAt: now - 8 * DAY_MS,
      });
      const result = evaluateWeaknessPlan({
        nodeId: 'k1',
        existingPlan: corruptPlan,
        isCorrect: true,
        consecutiveWrongOnNode: 0,
        mastery: 0.7,
        totalHistoryCount: 10,
        lastGraduatedAt: null,
        now,
      });
      expect(result).not.toBeNull();
      expect(result!.stage).toBe('consolidating');
    });

    it('mastery为NaN时按0处理，不会触发mastery毕业但超时仍能毕业', () => {
      const now = Date.now();
      const plan = makePlan({
        stage: 'identified',
        consecutiveCorrect: 0,
        stageEnteredAt: now - 8 * DAY_MS,
      });
      const result = evaluateWeaknessPlan({
        nodeId: 'k1',
        existingPlan: plan,
        isCorrect: false,
        consecutiveWrongOnNode: 1,
        mastery: NaN,
        totalHistoryCount: 10,
        lastGraduatedAt: null,
        now,
      });
      expect(result).not.toBeNull();
      expect(result!.stage).toBe('consolidating');
    });
  });
});
