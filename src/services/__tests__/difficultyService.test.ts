import { describe, it, expect } from 'vitest';
import {
  decayAbility,
  updateAbility,
  estimateAbility,
  recommendDifficulty,
  pickNextQuestion,
  type AbilityEstimate,
  type QuestionForDifficulty,
} from '../difficultyService';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('difficultyService EWMA能力估计 + i+1选题', () => {

  describe('decayAbility 时间衰减', () => {
    it('刚更新完(0天)不衰减', () => {
      const ability: AbilityEstimate = { nodeId: 'n1', theta: 1.5, updatedAt: Date.now() };
      const decayed = decayAbility(ability, Date.now());
      expect(decayed).toBeCloseTo(1.5, 5);
    });

    it('一个半衰期(14天)后向均值回归一半', () => {
      const ability: AbilityEstimate = { nodeId: 'n1', theta: 2.0, updatedAt: Date.now() - 14 * DAY_MS };
      const decayed = decayAbility(ability, Date.now());
      const expected = 1 + (2.0 - 1) * 0.5;
      expect(decayed).toBeCloseTo(expected, 5);
    });

    it('两个半衰期(28天)后向均值回归3/4', () => {
      const ability: AbilityEstimate = { nodeId: 'n1', theta: 2.0, updatedAt: Date.now() - 28 * DAY_MS };
      const decayed = decayAbility(ability, Date.now());
      const expected = 1 + (2.0 - 1) * 0.25;
      expect(decayed).toBeCloseTo(expected, 5);
    });

    it('极长时间(>100天)回归到默认能力1.0', () => {
      const ability: AbilityEstimate = { nodeId: 'n1', theta: 0.0, updatedAt: Date.now() - 200 * DAY_MS };
      const decayed = decayAbility(ability, Date.now());
      expect(decayed).toBeCloseTo(1.0, 1);
    });

    it('updatedAt在未来(异常)按0天处理不衰减', () => {
      const ability: AbilityEstimate = { nodeId: 'n1', theta: 0.5, updatedAt: Date.now() + 7 * DAY_MS };
      const decayed = decayAbility(ability, Date.now());
      expect(decayed).toBeCloseTo(0.5, 5);
    });
  });

  describe('updateAbility EWMA更新', () => {
    it('答对medium题：能力从1.0上升', () => {
      const updated = updateAbility({
        currentTheta: 1.0,
        questionDifficulty: 'medium',
        isCorrect: true,
        alpha: 0.3,
      });
      const obs = 1 + 0.5;
      const expected = 1.0 + 0.3 * (obs - 1.0);
      expect(updated).toBeCloseTo(expected, 5);
      expect(updated).toBeGreaterThan(1.0);
    });

    it('答错hard题：当前能力较高时会下降', () => {
      const updated = updateAbility({
        currentTheta: 2.0,
        questionDifficulty: 'hard',
        isCorrect: false,
        alpha: 0.3,
      });
      const obs = 2 - 0.5;
      const expected = 2.0 + 0.3 * (obs - 2.0);
      expect(updated).toBeCloseTo(expected, 5);
      expect(updated).toBeLessThan(2.0);
    });

    it('答对easy题：能力不上升太多(简单题不能说明能力强)', () => {
      const updatedEasy = updateAbility({
        currentTheta: 1.0,
        questionDifficulty: 'easy',
        isCorrect: true,
        alpha: 0.3,
      });
      const updatedHard = updateAbility({
        currentTheta: 1.0,
        questionDifficulty: 'hard',
        isCorrect: true,
        alpha: 0.3,
      });
      expect(updatedHard).toBeGreaterThan(updatedEasy);
    });

    it('答错easy题：能力大幅下降(简单题都不会说明能力差)', () => {
      const updatedEasy = updateAbility({
        currentTheta: 1.0,
        questionDifficulty: 'easy',
        isCorrect: false,
        alpha: 0.3,
      });
      const updatedHard = updateAbility({
        currentTheta: 1.0,
        questionDifficulty: 'hard',
        isCorrect: false,
        alpha: 0.3,
      });
      expect(updatedEasy).toBeLessThan(updatedHard);
    });

    it('能力值被clamp在[0,2]区间', () => {
      const veryLow = updateAbility({
        currentTheta: 0.0,
        questionDifficulty: 'easy',
        isCorrect: false,
        alpha: 1.0,
      });
      expect(veryLow).toBeGreaterThanOrEqual(0);
      const veryHigh = updateAbility({
        currentTheta: 2.0,
        questionDifficulty: 'hard',
        isCorrect: true,
        alpha: 1.0,
      });
      expect(veryHigh).toBeLessThanOrEqual(2);
    });
  });

  describe('estimateAbility 综合估计(衰减+更新)', () => {
    it('无历史记录时返回默认能力1.0', () => {
      const result = estimateAbility({
        nodeId: 'n1',
        records: [],
        now: Date.now(),
      });
      expect(result.theta).toBe(1.0);
    });

    it('冷启动(历史<3条)用默认能力做起点，答对medium后能力上升', () => {
      const now = Date.now();
      const result = estimateAbility({
        nodeId: 'n1',
        records: [
          { difficulty: 'medium', isCorrect: true, answeredAt: now - 1 * DAY_MS },
          { difficulty: 'medium', isCorrect: true, answeredAt: now },
        ],
        now,
      });
      expect(result.theta).toBeGreaterThan(1.0);
    });
  });

  describe('recommendDifficulty i+1难度推荐', () => {
    it('θ≈0(完全不会) → 推荐easy，禁止跳级到hard', () => {
      expect(recommendDifficulty(0, 0, false)).toBe('easy');
    });

    it('θ≈1(中等水平) → 推荐medium(i+1保持)', () => {
      expect(recommendDifficulty(1.0, 0, false)).toBe('medium');
    });

    it('θ≈2(高水平) → 推荐hard', () => {
      expect(recommendDifficulty(2.0, 0, false)).toBe('hard');
    });

    it('θ≈1.7(接近hard) → i+1推荐hard', () => {
      expect(recommendDifficulty(1.7, 0, false)).toBe('hard');
    });

    it('θ≈0.4(接近easy-medium边界) → 推荐easy(i-1保护)', () => {
      expect(recommendDifficulty(0.4, 0, false)).toBe('easy');
    });

    it('连续错≥3次(顽固错题)强制降级到easy', () => {
      expect(recommendDifficulty(1.8, 3, false)).toBe('easy');
      expect(recommendDifficulty(2.0, 5, false)).toBe('easy');
    });

    it('冷启动时推荐medium（不冒险）', () => {
      expect(recommendDifficulty(0.0, 0, true)).toBe('medium');
      expect(recommendDifficulty(2.0, 0, true)).toBe('medium');
    });
  });

  describe('pickNextQuestion 多候选选题', () => {
    function makeQ(id: string, diff: 'easy'|'medium'|'hard', freq: number, mastery: number, nextReviewAt: number): QuestionForDifficulty {
      return { id, difficulty: diff, examFreq: freq, masteryGap: 1 - mastery, dueForReview: nextReviewAt <= Date.now() };
    }

    it('推荐目标难度的题目优先被选中', () => {
      const now = Date.now();
      const questions = [
        makeQ('e1', 'easy', 5, 0.3, now),
        makeQ('m1', 'medium', 5, 0.5, now),
        makeQ('h1', 'hard', 5, 0.8, now),
      ];
      const picked = pickNextQuestion({
        questions,
        targetDifficulty: 'medium',
        examFreqMap: new Map(),
        now,
      });
      expect(picked?.id).toBe('m1');
    });

    it('没有目标难度题目时，选最接近的', () => {
      const now = Date.now();
      const questions = [
        makeQ('e1', 'easy', 5, 0.3, now),
        makeQ('h1', 'hard', 5, 0.8, now),
      ];
      const picked = pickNextQuestion({
        questions,
        targetDifficulty: 'medium',
        examFreqMap: new Map(),
        now,
      });
      expect(['e1', 'h1']).toContain(picked?.id);
    });

    it('到期复习题优先于未到期题', () => {
      const now = Date.now();
      const questions = [
        { ...makeQ('m-due', 'medium', 1, 0.5, now - DAY_MS), dueForReview: true },
        { ...makeQ('m-future', 'medium', 10, 0.5, now + 7 * DAY_MS), dueForReview: false },
      ];
      const picked = pickNextQuestion({
        questions,
        targetDifficulty: 'medium',
        examFreqMap: new Map(),
        now,
      });
      expect(picked?.id).toBe('m-due');
    });

    it('空题目列表返回null', () => {
      const picked = pickNextQuestion({
        questions: [],
        targetDifficulty: 'medium',
        examFreqMap: new Map(),
        now: Date.now(),
      });
      expect(picked).toBeNull();
    });
  });

  describe('NaN防御：能力值/时间戳为NaN时不传播NaN', () => {
    it('decayAbility: theta为NaN时回退到默认能力1.0', () => {
      const result = decayAbility(
        { nodeId: 'k1', theta: NaN, updatedAt: 0 },
        1000,
      );
      expect(Number.isNaN(result)).toBe(false);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThanOrEqual(2);
    });

    it('updateAbility: currentTheta为NaN时使用默认值，输出有限数', () => {
      const result = updateAbility({
        currentTheta: NaN,
        questionDifficulty: 'medium',
        isCorrect: true,
      });
      expect(Number.isNaN(result)).toBe(false);
      expect(Number.isFinite(result)).toBe(true);
    });

    it('recommendDifficulty: theta为NaN时按默认能力1.0推荐medium', () => {
      const result = recommendDifficulty(NaN, 0, false);
      expect(result).toBe('medium');
    });

    it('recommendDifficulty: consecutiveWrong为NaN时按0处理，不强制降级', () => {
      const result = recommendDifficulty(1.0, NaN, false);
      expect(result).toBe('medium');
    });

    it('estimateAbility: 记录中answeredAt为NaN时不崩溃', () => {
      const now = 1_000_000;
      const records = [{
        difficulty: 'medium' as const,
        isCorrect: true,
        answeredAt: NaN,
      }];
      const result = estimateAbility({
        nodeId: 'k1',
        records,
        now,
      });
      expect(Number.isNaN(result.theta)).toBe(false);
      expect(Number.isFinite(result.theta)).toBe(true);
    });
  });
});
