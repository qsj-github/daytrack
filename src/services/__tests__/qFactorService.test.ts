import { describe, it, expect } from 'vitest';
import { calculateQFactors, type QFactorInput } from '../qFactorService';

function makeInput(overrides: Partial<QFactorInput> = {}): QFactorInput {
  return {
    isCorrect: true,
    responseTimeMs: 30_000,
    optionChangeCount: 0,
    firstOption: 'A',
    correctAnswer: 'A',
    errorGene: undefined,
    consecutiveCorrectOnNode: 3,
    examDday: 10,
    isColdStart: false,
    ...overrides,
  };
}

describe('calculateQFactors 多因子q值计算', () => {

  describe('场景1: 全因子生效的答对场景', () => {
    it('用时30s、连续对3次、首次选对未改选、考期10天，各分项和最终值正确', () => {
      const input = makeInput({
        isCorrect: true,
        responseTimeMs: 30_000,
        optionChangeCount: 0,
        firstOption: 'A',
        correctAnswer: 'A',
        consecutiveCorrectOnNode: 3,
        examDday: 10,
        isColdStart: false,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.base).toBe(3.5);
      expect(result.breakdown.speedBonus).toBeCloseTo(0.3, 5);
      expect(result.breakdown.stabilityBonus).toBeCloseTo(0.3, 5);
      expect(result.breakdown.confidenceBonus).toBe(0.4);
      expect(result.breakdown.errorPenalty).toBe(0);
      expect(result.breakdown.dDayBonus).toBeCloseTo(0.2, 5);
      expect(result.breakdown.qBeforeClamp).toBeCloseTo(4.7, 5);
      expect(result.qFinal).toBe(4.7);
    });
  });

  describe('场景2: 标准错题场景', () => {
    it('错因为concept-misunderstood时，所有正向因子为0，惩罚生效', () => {
      const input = makeInput({
        isCorrect: false,
        errorGene: 'concept-misunderstood',
        responseTimeMs: 30_000,
        optionChangeCount: 0,
        firstOption: 'B',
        correctAnswer: 'A',
        consecutiveCorrectOnNode: 0,
        examDday: 10,
        isColdStart: false,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.base).toBe(1.0);
      expect(result.breakdown.speedBonus).toBe(0);
      expect(result.breakdown.stabilityBonus).toBe(0);
      expect(result.breakdown.confidenceBonus).toBe(0);
      expect(result.breakdown.errorPenalty).toBe(1.5);
      expect(result.breakdown.dDayBonus).toBe(0);
      expect(result.qFinal).toBe(0);
    });
  });

  describe('场景3: 冷启动错题', () => {
    it('冷启动时使用unknown默认惩罚', () => {
      const input = makeInput({
        isCorrect: false,
        errorGene: 'concept-misunderstood',
        isColdStart: true,
        consecutiveCorrectOnNode: 0,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.errorPenalty).toBe(0.8);
      expect(result.breakdown.base).toBe(1.0);
      expect(result.qFinal).toBeCloseTo(0.2, 1);
    });
  });

  describe('场景4: 未设置考期(examDday=-1)', () => {
    it('dDayBonus为0', () => {
      const input = makeInput({
        isCorrect: true,
        examDday: -1,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.dDayBonus).toBe(0);
    });

    it('examDday<-1时按-1处理，dDayBonus为0', () => {
      const input = makeInput({
        isCorrect: true,
        examDday: -5,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.dDayBonus).toBe(0);
    });
  });

  describe('场景5: 答题用时超60s', () => {
    it('speedBonus为0', () => {
      const input = makeInput({
        isCorrect: true,
        responseTimeMs: 90_000,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.speedBonus).toBe(0);
    });
  });

  describe('场景6: 答对但改选过', () => {
    it('confidenceBonus为0', () => {
      const input = makeInput({
        isCorrect: true,
        optionChangeCount: 2,
        firstOption: 'B',
        correctAnswer: 'A',
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.confidenceBonus).toBe(0);
    });
  });

  describe('场景7: 答错但手速快', () => {
    it('所有正向因子为0，无speedBonus', () => {
      const input = makeInput({
        isCorrect: false,
        responseTimeMs: 5_000,
        errorGene: 'careless',
        consecutiveCorrectOnNode: 5,
        examDday: 5,
        isColdStart: false,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.speedBonus).toBe(0);
      expect(result.breakdown.stabilityBonus).toBe(0);
      expect(result.breakdown.confidenceBonus).toBe(0);
      expect(result.breakdown.dDayBonus).toBe(0);
      expect(result.breakdown.errorPenalty).toBe(0.2);
      expect(result.breakdown.base).toBe(1.0);
      expect(result.qFinal).toBeCloseTo(0.8, 1);
    });
  });

  describe('场景8: 极端值边界', () => {
    it('全因子拉满qFinal不超过5', () => {
      const input = makeInput({
        isCorrect: true,
        responseTimeMs: 1_000,
        optionChangeCount: 0,
        firstOption: 'A',
        correctAnswer: 'A',
        consecutiveCorrectOnNode: 5,
        examDday: 0,
        isColdStart: false,
      });

      const result = calculateQFactors(input);

      expect(result.qFinal).toBeLessThanOrEqual(5);
      expect(result.qFinal).toBe(5);
    });

    it('惩罚拉满qFinal不低于0', () => {
      const input = makeInput({
        isCorrect: false,
        errorGene: 'concept-misunderstood',
        isColdStart: false,
        consecutiveCorrectOnNode: 0,
        examDday: -1,
      });

      const result = calculateQFactors(input);

      expect(result.qFinal).toBeGreaterThanOrEqual(0);
      expect(result.qFinal).toBe(0);
    });
  });

  describe('场景9: responseTimeMs异常值截断', () => {
    it('0ms被截断到最小值1000ms', () => {
      const input = makeInput({
        isCorrect: true,
        responseTimeMs: 0,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.speedBonus).toBeGreaterThan(0.58);
    });

    it('10分钟(600000ms)被截断到最大值60000ms', () => {
      const input = makeInput({
        isCorrect: true,
        responseTimeMs: 600_000,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.speedBonus).toBe(0);
    });
  });

  describe('场景10: errorGene为空的非冷启动错题', () => {
    it('使用unknown默认惩罚', () => {
      const input = makeInput({
        isCorrect: false,
        errorGene: undefined,
        isColdStart: false,
        consecutiveCorrectOnNode: 0,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.errorPenalty).toBe(0.8);
    });
  });

  describe('附加边界测试', () => {
    it('firstOption为undefined时confidenceBonus为0', () => {
      const input = makeInput({
        isCorrect: true,
        optionChangeCount: 0,
        firstOption: undefined,
        correctAnswer: 'A',
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.confidenceBonus).toBe(0);
    });

    it('consecutiveCorrectOnNode超过5时截断到5', () => {
      const input = makeInput({
        isCorrect: true,
        consecutiveCorrectOnNode: 10,
        optionChangeCount: 0,
        firstOption: 'A',
        correctAnswer: 'A',
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.stabilityBonus).toBe(0.5);
    });

    it('consecutiveCorrectOnNode为负数时截断到0', () => {
      const input = makeInput({
        isCorrect: true,
        consecutiveCorrectOnNode: -1,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.stabilityBonus).toBe(0);
    });

    it('非冷启动错题且errorGene为careless，惩罚最小', () => {
      const input = makeInput({
        isCorrect: false,
        errorGene: 'careless',
        isColdStart: false,
        consecutiveCorrectOnNode: 0,
        examDday: -1,
      });

      const result = calculateQFactors(input);

      expect(result.breakdown.errorPenalty).toBe(0.2);
      expect(result.qFinal).toBeCloseTo(0.8, 1);
    });

    it('考期30天及以上时dDayBonus为0', () => {
      const input = makeInput({
        isCorrect: true,
        examDday: 30,
      });

      const result = calculateQFactors(input);
      expect(result.breakdown.dDayBonus).toBe(0);

      const input2 = makeInput({ isCorrect: true, examDday: 60 });
      const result2 = calculateQFactors(input2);
      expect(result2.breakdown.dDayBonus).toBe(0);
    });

    it('考期0天(考试当天)dDayBonus最大', () => {
      const input = makeInput({
        isCorrect: true,
        examDday: 0,
      });

      const result = calculateQFactors(input);
      expect(result.breakdown.dDayBonus).toBeCloseTo(0.3, 5);
    });

    it('qFinal保留1位小数', () => {
      const input = makeInput({
        isCorrect: true,
        responseTimeMs: 25_000,
        optionChangeCount: 1,
        consecutiveCorrectOnNode: 2,
        examDday: 20,
      });

      const result = calculateQFactors(input);
      const rounded = Math.round(result.qFinal * 10) / 10;
      expect(result.qFinal).toBe(rounded);
    });
  });

  describe('NaN防御：脏数据不传播NaN到输出', () => {
    it('responseTimeMs为NaN时使用max值兜底，不输出NaN', () => {
      const result = calculateQFactors(makeInput({ responseTimeMs: NaN }));
      expect(Number.isNaN(result.qFinal)).toBe(false);
      expect(Number.isFinite(result.qFinal)).toBe(true);
    });

    it('consecutiveCorrectOnNode为NaN时使用0兜底', () => {
      const result = calculateQFactors(makeInput({ consecutiveCorrectOnNode: NaN }));
      expect(Number.isNaN(result.qFinal)).toBe(false);
      expect(Number.isFinite(result.qFinal)).toBe(true);
    });

    it('examDday为NaN时视为未设置(-1)，dDayBonus为0', () => {
      const result = calculateQFactors(makeInput({ examDday: NaN, isCorrect: true }));
      expect(Number.isNaN(result.qFinal)).toBe(false);
      expect(result.breakdown.dDayBonus).toBe(0);
    });
  });
});
