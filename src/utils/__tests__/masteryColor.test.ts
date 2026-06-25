import { describe, it, expect } from 'vitest';
import { getMasteryColor, getMasterySoftColor, getMasteryLabel, getErrorGeneColor } from '../masteryColor';

// ═══════════════════════════════════════════════
// getMasteryColor — 5 档色阶（边界 30/50/70/85）
// ═══════════════════════════════════════════════

describe('getMasteryColor', () => {
  it('rate < 30 返回 critical（严重薄弱）', () => {
    expect(getMasteryColor(0)).toBe('var(--color-data-critical)');
    expect(getMasteryColor(29)).toBe('var(--color-data-critical)');
  });

  it('边界 30 进入 warning 档', () => {
    expect(getMasteryColor(30)).toBe('var(--color-data-warning)');
    expect(getMasteryColor(49)).toBe('var(--color-data-warning)');
  });

  it('边界 50 进入 caution 档', () => {
    expect(getMasteryColor(50)).toBe('var(--color-data-caution)');
    expect(getMasteryColor(69)).toBe('var(--color-data-caution)');
  });

  it('边界 70 进入 normal 档', () => {
    expect(getMasteryColor(70)).toBe('var(--color-data-normal)');
    expect(getMasteryColor(84)).toBe('var(--color-data-normal)');
  });

  it('边界 85 进入 good 档（优秀）', () => {
    expect(getMasteryColor(85)).toBe('var(--color-data-good)');
    expect(getMasteryColor(100)).toBe('var(--color-data-good)');
  });
});

// ═══════════════════════════════════════════════
// getMasteryLabel — 5 档中文标签
// ═══════════════════════════════════════════════

describe('getMasteryLabel', () => {
  it('各档位返回对应中文标签', () => {
    expect(getMasteryLabel(25)).toBe('严重薄弱');
    expect(getMasteryLabel(40)).toBe('薄弱');
    expect(getMasteryLabel(60)).toBe('一般');
    expect(getMasteryLabel(80)).toBe('良好');
    expect(getMasteryLabel(90)).toBe('优秀');
  });

  it('边界值归属正确档位', () => {
    expect(getMasteryLabel(29)).toBe('严重薄弱');
    expect(getMasteryLabel(30)).toBe('薄弱');
    expect(getMasteryLabel(49)).toBe('薄弱');
    expect(getMasteryLabel(50)).toBe('一般');
    expect(getMasteryLabel(69)).toBe('一般');
    expect(getMasteryLabel(70)).toBe('良好');
    expect(getMasteryLabel(84)).toBe('良好');
    expect(getMasteryLabel(85)).toBe('优秀');
  });
});

// ═══════════════════════════════════════════════
// getMasterySoftColor — 柔和背景色
// ═══════════════════════════════════════════════

describe('getMasterySoftColor', () => {
  it('各档位返回对应柔和背景', () => {
    expect(getMasterySoftColor(20)).toBe('var(--color-error-soft)');
    expect(getMasterySoftColor(40)).toBe('var(--color-warning-soft)');
    expect(getMasterySoftColor(60)).toBe('var(--card-tint-yellow)');
    expect(getMasterySoftColor(80)).toBe('var(--color-info-soft)');
    expect(getMasterySoftColor(90)).toBe('var(--color-success-soft)');
  });
});

// ═══════════════════════════════════════════════
// getErrorGeneColor — 错因类型 → 语义色映射
// ═══════════════════════════════════════════════

describe('getErrorGeneColor', () => {
  it('概念类错因返回 concept 色', () => {
    expect(getErrorGeneColor('concept-forgotten')).toBe('var(--color-gene-concept)');
    expect(getErrorGeneColor('concept-misunderstood')).toBe('var(--color-gene-concept)');
    expect(getErrorGeneColor('概念遗忘')).toBe('var(--color-gene-concept)');
    // “概念混淆”含“概念”关键字，命中 concept 分支（先于 logic 分支）
    expect(getErrorGeneColor('概念混淆')).toBe('var(--color-gene-concept)');
  });

  it('粗心/审题类返回 careless 色', () => {
    expect(getErrorGeneColor('careless')).toBe('var(--color-gene-careless)');
    expect(getErrorGeneColor('misreading')).toBe('var(--color-gene-careless)');
    expect(getErrorGeneColor('粗心大意')).toBe('var(--color-gene-careless)');
    expect(getErrorGeneColor('审题不清')).toBe('var(--color-gene-careless)');
  });

  it('方法/计算类返回 method 色', () => {
    expect(getErrorGeneColor('method')).toBe('var(--color-gene-method)');
    expect(getErrorGeneColor('calculation')).toBe('var(--color-gene-method)');
    expect(getErrorGeneColor('计算失误')).toBe('var(--color-gene-method)');
    expect(getErrorGeneColor('application-failure')).toBe('var(--color-gene-method)');
  });

  it('逻辑/混淆类返回 logic 色（不含 concept 关键字时）', () => {
    expect(getErrorGeneColor('logic-gap')).toBe('var(--color-gene-logic)');
    expect(getErrorGeneColor('confusion')).toBe('var(--color-gene-logic)');
    expect(getErrorGeneColor('逻辑跳跃')).toBe('var(--color-gene-logic)');
  });

  it('未知类型返回 other 色（兜底）', () => {
    expect(getErrorGeneColor('time-pressure')).toBe('var(--color-gene-other)');
    expect(getErrorGeneColor('unknown-category')).toBe('var(--color-gene-other)');
    expect(getErrorGeneColor('')).toBe('var(--color-gene-other)');
  });
});
