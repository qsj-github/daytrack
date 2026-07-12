import { describe, it, expect } from 'vitest';
import {
  getUrgencyMultiplier,
  getErrorCompression,
  adjustInterval,
  type IntervalInput,
} from '../intervalService';

describe('intervalService 考期动态间隔 + 错因压缩', () => {

  describe('getUrgencyMultiplier 考期紧迫系数', () => {
    it('距考试90天及以上 → multiplier=1.0（正常节奏）', () => {
      expect(getUrgencyMultiplier(90)).toBe(1.0);
      expect(getUrgencyMultiplier(120)).toBe(1.0);
      expect(getUrgencyMultiplier(365)).toBe(1.0);
    });

    it('距考试60~89天 → multiplier=0.8', () => {
      expect(getUrgencyMultiplier(60)).toBe(0.8);
      expect(getUrgencyMultiplier(75)).toBe(0.8);
      expect(getUrgencyMultiplier(89)).toBe(0.8);
    });

    it('距考试30~59天 → multiplier=0.6', () => {
      expect(getUrgencyMultiplier(30)).toBe(0.6);
      expect(getUrgencyMultiplier(45)).toBe(0.6);
      expect(getUrgencyMultiplier(59)).toBe(0.6);
    });

    it('距考试14~29天 → multiplier=0.4', () => {
      expect(getUrgencyMultiplier(14)).toBe(0.4);
      expect(getUrgencyMultiplier(21)).toBe(0.4);
      expect(getUrgencyMultiplier(29)).toBe(0.4);
    });

    it('距考试7~13天 → multiplier=0.25', () => {
      expect(getUrgencyMultiplier(7)).toBe(0.25);
      expect(getUrgencyMultiplier(10)).toBe(0.25);
      expect(getUrgencyMultiplier(13)).toBe(0.25);
    });

    it('距考试0~6天 → multiplier=0.15（最紧迫）', () => {
      expect(getUrgencyMultiplier(0)).toBe(0.15);
      expect(getUrgencyMultiplier(3)).toBe(0.15);
      expect(getUrgencyMultiplier(6)).toBe(0.15);
    });

    it('未设置考期(examDday=-1) → 默认1.0', () => {
      expect(getUrgencyMultiplier(-1)).toBe(1.0);
    });

    it('异常examDday<-1 → 按-1处理返回1.0', () => {
      expect(getUrgencyMultiplier(-10)).toBe(1.0);
      expect(getUrgencyMultiplier(-100)).toBe(1.0);
    });
  });

  describe('getErrorCompression 错因压缩系数', () => {
    it('答对时无论错因是什么，压缩系数都是1.0（不压缩）', () => {
      expect(getErrorCompression(true, undefined)).toBe(1.0);
      expect(getErrorCompression(true, 'careless')).toBe(1.0);
      expect(getErrorCompression(true, 'concept-misunderstood')).toBe(1.0);
    });

    it('答错careless → 1.1（偶发粗心，轻微延长）', () => {
      expect(getErrorCompression(false, 'careless')).toBe(1.1);
    });

    it('答错misreading或time-pressure → 1.0（非知识问题，不调整）', () => {
      expect(getErrorCompression(false, 'misreading')).toBe(1.0);
      expect(getErrorCompression(false, 'time-pressure')).toBe(1.0);
    });

    it('答错calculation → 0.7（轻度压缩）', () => {
      expect(getErrorCompression(false, 'calculation')).toBe(0.7);
    });

    it('答错method → 0.6（中度压缩）', () => {
      expect(getErrorCompression(false, 'method')).toBe(0.6);
    });

    it('答错application-failure/logic-gap → 0.5（较严重压缩）', () => {
      expect(getErrorCompression(false, 'application-failure')).toBe(0.5);
      expect(getErrorCompression(false, 'logic-gap')).toBe(0.5);
    });

    it('答错concept-forgotten → 0.35（遗忘，大幅压缩）', () => {
      expect(getErrorCompression(false, 'concept-forgotten')).toBe(0.35);
    });

    it('答错confusion/knowledge-gap → 0.25（严重压缩）', () => {
      expect(getErrorCompression(false, 'confusion')).toBe(0.25);
      expect(getErrorCompression(false, 'knowledge-gap')).toBe(0.25);
    });

    it('答错concept-misunderstood → 0.2（最严重压缩）', () => {
      expect(getErrorCompression(false, 'concept-misunderstood')).toBe(0.2);
    });

    it('答错冷启动 → unknown默认0.6', () => {
      expect(getErrorCompression(false, 'concept-misunderstood', true)).toBe(0.6);
      expect(getErrorCompression(false, undefined, true)).toBe(0.6);
    });

    it('答错非冷启动且errorGene为空 → unknown默认0.6', () => {
      expect(getErrorCompression(false, undefined, false)).toBe(0.6);
    });

    it('答错非冷启动且errorGene未知 → 降级到unknown=0.6', () => {
      expect(getErrorCompression(false, 'unknown', false)).toBe(0.6);
    });
  });

  describe('adjustInterval 完整间隔调整', () => {
    it('正常答对+无考期：间隔=原始SM-2间隔', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 6,
        isCorrect: true,
        examDday: -1,
      };
      const r = adjustInterval(input);
      expect(r.finalIntervalDays).toBe(6);
      expect(r.urgencyMultiplier).toBe(1.0);
      expect(r.errorCompression).toBe(1.0);
      expect(r.baseInterval).toBe(6);
    });

    it('考期10天(7-14档)+答错concept-misunderstood：双重压缩（6×0.25×0.2=0.3→被保底夹到0.5）', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 6,
        isCorrect: false,
        examDday: 10,
        errorGene: 'concept-misunderstood',
        isColdStart: false,
      };
      const r = adjustInterval(input);
      expect(r.urgencyMultiplier).toBe(0.25);
      expect(r.errorCompression).toBe(0.2);
      expect(r.finalIntervalDays).toBe(0.5);
    });

    it('考期5天(0-7档)+答错concept-misunderstood：极端压缩被MIN夹到0.5天', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 6,
        isCorrect: false,
        examDday: 5,
        errorGene: 'concept-misunderstood',
        isColdStart: false,
      };
      const r = adjustInterval(input);
      expect(r.urgencyMultiplier).toBe(0.15);
      expect(r.errorCompression).toBe(0.2);
      expect(r.finalIntervalDays).toBe(0.5);
    });

    it('考期45天(30-59档)+答错careless：考期压缩但粗心延长，综合=10×0.6×1.1=6.6', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 10,
        isCorrect: false,
        examDday: 45,
        errorGene: 'careless',
        isColdStart: false,
      };
      const r = adjustInterval(input);
      expect(r.finalIntervalDays).toBeCloseTo(6.6, 5);
    });

    it('首次答错间隔1天+考期3天+concept-misunderstood：压缩到0.5天保底', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 1,
        isCorrect: false,
        examDday: 3,
        errorGene: 'concept-misunderstood',
        isColdStart: false,
      };
      const r = adjustInterval(input);
      expect(r.finalIntervalDays).toBe(0.5);
    });

    it('考期90+天+答对：原始间隔不变', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 15,
        isCorrect: true,
        examDday: 100,
      };
      const r = adjustInterval(input);
      expect(r.finalIntervalDays).toBe(15);
    });

    it('考期20天(14-29档)+答对：仅考期压缩，错因不压缩', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 10,
        isCorrect: true,
        examDday: 20,
      };
      const r = adjustInterval(input);
      expect(r.urgencyMultiplier).toBe(0.4);
      expect(r.errorCompression).toBe(1.0);
      expect(r.finalIntervalDays).toBe(4);
    });

    it('冷启动答错：使用unknown默认压缩系数0.6', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 5,
        isCorrect: false,
        examDday: -1,
        errorGene: 'concept-misunderstood',
        isColdStart: true,
      };
      const r = adjustInterval(input);
      expect(r.errorCompression).toBe(0.6);
      expect(r.finalIntervalDays).toBe(3);
    });

    it('finalIntervalDays保留1位小数', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 7,
        isCorrect: false,
        examDday: 25,
        errorGene: 'method',
        isColdStart: false,
      };
      const r = adjustInterval(input);
      const rounded = Math.round(r.finalIntervalDays * 10) / 10;
      expect(r.finalIntervalDays).toBe(rounded);
    });

    it('极端长间隔正常计算不失真', () => {
      const input: IntervalInput = {
        sm2IntervalDays: 100,
        isCorrect: true,
        examDday: 120,
      };
      const r = adjustInterval(input);
      expect(r.finalIntervalDays).toBe(100);
    });
  });

  describe('NaN防御：脏数据不产生NaN输出', () => {
    it('sm2IntervalDays为NaN时返回保底值0.5，不输出NaN', () => {
      const r = adjustInterval({
        sm2IntervalDays: NaN,
        isCorrect: true,
        examDday: -1,
        isColdStart: false,
      });
      expect(Number.isNaN(r.finalIntervalDays)).toBe(false);
      expect(Number.isFinite(r.finalIntervalDays)).toBe(true);
      expect(r.finalIntervalDays).toBeGreaterThanOrEqual(0.5);
    });

    it('examDday为NaN时视为未设置，使用默认乘数1.0', () => {
      const r = adjustInterval({
        sm2IntervalDays: 10,
        isCorrect: true,
        examDday: NaN,
        isColdStart: false,
      });
      expect(r.urgencyMultiplier).toBe(1.0);
      expect(r.finalIntervalDays).toBe(10);
    });

    it('getUrgencyMultiplier(NaN)返回默认值1.0', () => {
      expect(getUrgencyMultiplier(NaN)).toBe(1.0);
    });
  });
});
