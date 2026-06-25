/**
 * 根据掌握度/正确率百分比返回对应的数据色彩 token
 * 5 档色阶：严重薄弱 → 薄弱 → 一般 → 良好 → 优秀
 */
export function getMasteryColor(rate: number): string {
  if (rate < 30) return 'var(--color-data-critical)';
  if (rate < 50) return 'var(--color-data-warning)';
  if (rate < 70) return 'var(--color-data-caution)';
  if (rate < 85) return 'var(--color-data-normal)';
  return 'var(--color-data-good)';
}

/**
 * 根据掌握度返回柔和背景色 token
 */
export function getMasterySoftColor(rate: number): string {
  if (rate < 30) return 'var(--color-error-soft)';
  if (rate < 50) return 'var(--color-warning-soft)';
  if (rate < 70) return 'var(--card-tint-yellow)';
  if (rate < 85) return 'var(--color-info-soft)';
  return 'var(--color-success-soft)';
}

/**
 * 根据掌握度返回中文等级标签
 */
export function getMasteryLabel(rate: number): string {
  if (rate < 30) return '严重薄弱';
  if (rate < 50) return '薄弱';
  if (rate < 70) return '一般';
  if (rate < 85) return '良好';
  return '优秀';
}

/**
 * 错因类型 → 语义色映射
 */
export function getErrorGeneColor(category: string): string {
  if (category.includes('concept') || category.includes('概念') || category.includes('遗忘') || category.includes('误解')) {
    return 'var(--color-gene-concept)';
  }
  if (category.includes('careless') || category.includes('粗心') || category.includes('misreading') || category.includes('审题')) {
    return 'var(--color-gene-careless)';
  }
  if (category.includes('method') || category.includes('calculation') || category.includes('计算') || category.includes('方法') || category.includes('application') || category.includes('应用')) {
    return 'var(--color-gene-method)';
  }
  if (category.includes('logic') || category.includes('逻辑') || category.includes('confusion') || category.includes('混淆')) {
    return 'var(--color-gene-logic)';
  }
  return 'var(--color-gene-other)';
}
