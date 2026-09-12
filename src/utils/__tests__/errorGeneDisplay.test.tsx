import { describe, it, expect } from 'vitest';
import { geneLabel, errorGeneIcon } from '../errorGeneDisplay';
import type { ErrorGeneCategory } from '@/types';

describe('geneLabel', () => {
  it('英文 category key 映射为中文名', () => {
    expect(geneLabel('concept-forgotten')).toBe('概念遗忘');
    expect(geneLabel('careless')).toBe('粗心大意');
    expect(geneLabel('application-failure')).toBe('应用困难');
  });

  it('历史落库的中文类别原样返回', () => {
    expect(geneLabel('概念混淆')).toBe('概念混淆');
    expect(geneLabel('计算错误')).toBe('计算错误');
  });

  it('未知类别原样返回', () => {
    expect(geneLabel('brand-new-category')).toBe('brand-new-category');
  });
});

describe('errorGeneIcon', () => {
  const all: ErrorGeneCategory[] = [
    'concept-forgotten', 'concept-misunderstood', 'application-failure',
    'confusion', 'misreading', 'careless', 'calculation', 'method',
    'time-pressure', 'logic-gap', 'knowledge-gap', 'unknown',
  ];

  it('覆盖全部 12 种 ErrorGeneCategory,无 undefined', () => {
    all.forEach(c => {
      expect(errorGeneIcon(c), `missing icon for ${c}`).toBeTruthy();
    });
  });

  it('中文历史值也返回图标(经归一化)', () => {
    expect(errorGeneIcon('概念混淆')).toBeTruthy();
    expect(errorGeneIcon('粗心')).toBeTruthy();
  });

  it('未知值返回兜底图标 CircleDashed', () => {
    expect(errorGeneIcon('whatever-unknown')).toBeTruthy();
  });
});