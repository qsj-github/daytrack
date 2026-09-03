import { describe, it, expect } from 'vitest';
import {
  getRealExamYears, getPaperMeta, getEssayMeta, getQuestionNo,
  getChoiceSubjectArea, getEssaySubjectArea, CHOICE_SCORE, EXAM_TIME_LIMIT_MINUTES,
} from '../examPaperMeta';

describe('408 卷面元数据完整性', () => {
  it('覆盖 2009-2025 全部 17 套', () => {
    expect(getRealExamYears()).toEqual([
      2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016,
      2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025,
    ]);
  });

  it('每套大题分值合计恰为 70 分，且均为 7 道大题', () => {
    for (const year of getRealExamYears()) {
      const meta = getPaperMeta(year);
      expect(meta, `${year} 元数据缺失`).toBeDefined();
      const sum = meta!.essays.reduce((s, e) => s + e.score, 0);
      expect(sum, `${year} 大题分值合计 ${sum} ≠ 70`).toBe(70);
      expect(meta!.essays, `${year} 大题数量`).toHaveLength(7);
    }
  });

  it('卷面满分：标准年 150，2020（缺 1 道单选）为 148', () => {
    expect(getPaperMeta(2022)!.fullScore).toBe(150);
    expect(getPaperMeta(2020)!.fullScore).toBe(148);
    expect(getPaperMeta(2020)!.note).toBeTruthy();
  });

  it('examId 与 subjectsConfig 的 408 条目 id 一致', () => {
    expect(getPaperMeta(2022)!.examId).toBe('exam-408-2022');
    expect(getPaperMeta(2009)!.examId).toBe('exam-408-2009');
  });

  it('常量：单选 2 分/题，标准时长 180 分钟', () => {
    expect(CHOICE_SCORE).toBe(2);
    expect(EXAM_TIME_LIMIT_MINUTES).toBe(180);
  });
});

describe('大题科目分布（年份例外已修正）', () => {
  const cases: [number, Record<number, string>][] = [
    [2022, { 41: 'ds', 43: 'co', 45: 'os', 47: 'cn' }],          // 标准年
    [2014, { 41: 'ds', 42: 'ds', 43: 'cn', 44: 'co', 45: 'co', 46: 'os', 47: 'os' }], // 43 为网络题
    [2016, { 41: 'cn', 42: 'ds', 43: 'ds', 44: 'co', 45: 'co', 46: 'os', 47: 'os' }], // 41 为网络题
    [2018, { 41: 'ds', 42: 'ds', 43: 'co', 44: 'co', 45: 'os', 46: 'os', 47: 'cn' }],
    [2019, { 41: 'ds', 43: 'os', 44: 'os', 45: 'co', 46: 'co', 47: 'cn' }],          // 43/44 OS、45/46 CO
    [2023, { 45: 'os', 46: 'os' }],                                // 46 题库 nodeId 误标 co，元数据修正为 os
    [2025, { 43: 'co', 44: 'co' }],                                // 44 题库 nodeId 误标 os，元数据修正为 co
  ];

  it.each(cases)('%i 年科目映射', (year, expected) => {
    const meta = getPaperMeta(year)!;
    for (const [no, subject] of Object.entries(expected)) {
      expect(getEssaySubjectArea(Number(no), undefined, meta), `${year}-${no}`).toBe(subject);
    }
  });

  it('各科大题总分配平：ds23 / co23 / os15 / cn9（按元数据统计）', () => {
    // 标准年校验。例外年不在列：
    // - 2009: ds 25 / co 21（单选 DS 10 题 20 分、CO 12 题 24 分，官方已知布局差异）
    // - 2014/2016/2018/2019/2020: 大题科目换位（上文单测覆盖）
    // - 2025: co 21 / os 17（新卷科目配比调整，总分仍为 70）
    for (const year of [2010, 2011, 2012, 2013, 2015, 2017, 2021, 2022, 2023, 2024]) {
      const meta = getPaperMeta(year)!;
      const sumBy = (s: string) => meta.essays.filter(e => e.subject === s).reduce((acc, e) => acc + e.score, 0);
      expect(sumBy('ds'), `${year} ds 大题`).toBe(23);
      expect(sumBy('co'), `${year} co 大题`).toBe(23);
      expect(sumBy('os'), `${year} os 大题`).toBe(15);
      expect(sumBy('cn'), `${year} cn 大题`).toBe(9);
    }
  });

  it('2009/2025 例外年：科目配比偏离标准但大题总分仍为 70', () => {
    for (const year of [2009, 2025]) {
      const meta = getPaperMeta(year)!;
      const sum = meta.essays.reduce((s, e) => s + e.score, 0);
      expect(sum, `${year} 大题总分`).toBe(70);
    }
    const m2009 = getPaperMeta(2009)!;
    expect(m2009.essays.filter(e => e.subject === 'ds').reduce((s, e) => s + e.score, 0)).toBe(25);
    const m2025 = getPaperMeta(2025)!;
    expect(m2025.essays.filter(e => e.subject === 'os').reduce((s, e) => s + e.score, 0)).toBe(17);
  });
});

describe('工具函数', () => {
  it('getQuestionNo 解析 id 尾号', () => {
    expect(getQuestionNo('exam-2022年计算机统考真题及解析-001')).toBe(1);
    expect(getQuestionNo('exam-2022年计算机统考真题及解析-041')).toBe(41);
    expect(getQuestionNo('no-tail')).toBe(0);
  });

  it('单选科目：nodeId 优先，无映射走边界兜底', () => {
    const meta = getPaperMeta(2022)!;
    expect(getChoiceSubjectArea(1, undefined, meta)).toBe('ds');    // 边界内
    expect(getChoiceSubjectArea(15, undefined, meta)).toBe('co');
    expect(getChoiceSubjectArea(25, undefined, meta)).toBe('os');
    expect(getChoiceSubjectArea(35, undefined, meta)).toBe('cn');
    expect(getChoiceSubjectArea(35, 'ds-3-1', meta)).toBe('ds');    // nodeId 覆盖边界
    expect(getChoiceSubjectArea(35, 'xx-1', meta)).toBe('cn');      // 非法前缀回退边界
  });

  it('2018 单选边界例外：DS 1-10 / CN 32-40', () => {
    const meta = getPaperMeta(2018)!;
    expect(getChoiceSubjectArea(10, undefined, meta)).toBe('ds');
    expect(getChoiceSubjectArea(11, undefined, meta)).toBe('co');
    expect(getChoiceSubjectArea(32, undefined, meta)).toBe('cn');
  });

  it('getEssayMeta 查询大题分值', () => {
    const meta = getPaperMeta(2016)!;
    expect(getEssayMeta(meta, 41)?.score).toBe(9);
    expect(getEssayMeta(meta, 45)?.score).toBe(14);
    expect(getEssayMeta(meta, 48)).toBeUndefined();
  });
});
