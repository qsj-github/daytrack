import { describe, it, expect } from 'vitest';
import {
  getChapters,
  getSectionNodes,
  getNodePdfLocation,
  getSectionPageRange,
  computeSectionScrollProgress,
  getChapterTitle,
  getChaptersByNumber,
  getPdfUrl,
  getPdfFileName,
} from '../chapterTree';

const SUBJECTS = ['wangdao-structures', 'wangdao-os', 'wangdao-organization', 'wangdao-network'] as const;

describe('chapterTree 章节构建', () => {
  it('4 科均能注册章节与小节', () => {
    for (const s of SUBJECTS) {
      expect(getChapters(s).length).toBeGreaterThan(0);
      expect(getSectionNodes(s).length).toBeGreaterThan(0);
      expect(getChaptersByNumber(s).size).toBeGreaterThan(0);
    }
  });

  it('未知科目回退到数据结构（默认）', () => {
    expect(getSectionNodes('unknown-subject')).toEqual(getSectionNodes('wangdao-structures'));
    expect(getChaptersByNumber('unknown-subject')).toEqual(getChaptersByNumber('wangdao-structures'));
  });

  it('getSectionNodes 每个 section 去重', () => {
    const seen = new Set<string>();
    for (const s of SUBJECTS) {
      for (const n of getSectionNodes(s)) {
        expect(seen.has(`${s}:${n.section}`)).toBe(false);
        seen.add(`${s}:${n.section}`);
      }
    }
  });
});

describe('chapterTree getNodePdfLocation', () => {
  it('命中精确小节页', () => {
    expect(getNodePdfLocation('wangdao-structures', 'ds-1.1-concept')).toEqual({ pdfIndex: 0, page: 1 });
    expect(getNodePdfLocation('wangdao-structures', 'ds-3.4-array')).toEqual({ pdfIndex: 0, page: 100 });
  });

  it('未知 nodeId 返回 undefined', () => {
    expect(getNodePdfLocation('wangdao-structures', 'ds-99.99-none')).toBeUndefined();
  });

  it('4 科每个目录小节都能解析到某个页（完整覆盖）', () => {
    for (const s of SUBJECTS) {
      for (const n of getSectionNodes(s)) {
        expect(getNodePdfLocation(s, n.id), `${s}:${n.section}`).toBeDefined();
      }
    }
  });
});

describe('chapterTree getSectionPageRange', () => {
  it('范围内小节：起点=当前页，终点=下一小节页-1', () => {
    // ds 1.1 page1，1.2 page4 → [1, 3]
    expect(getSectionPageRange('wangdao-structures', 'ds-1.1-concept')).toEqual({
      pdfIndex: 0, startPage: 1, endPage: 3,
    });
    // ds 1.2 page4，2.1 page12 → [4, 11]
    expect(getSectionPageRange('wangdao-structures', 'ds-1.2-complexity')).toEqual({
      pdfIndex: 0, startPage: 4, endPage: 11,
    });
  });

  it('末节：终点=所在 PDF 末页', () => {
    // ds 末节 8.7 外部排序 page 387，无下一节 → endPage=pdf endPage 399
    expect(getSectionPageRange('wangdao-structures', 'ds-8.7-summary')).toEqual({
      pdfIndex: 0, startPage: 387, endPage: 399,
    });
  });

  it('未知小节的最后一节兜底：startPage=endPage=当前页', () => {
    expect(getSectionPageRange('wangdao-structures', 'ds-99.99-none')).toBeUndefined();
  });
});

describe('chapterTree getChapterTitle', () => {
  it('优先使用 pageMap.chapterPageMap 的 title', () => {
    expect(getChapterTitle('wangdao-structures', 1)).toBe('第1章 绪论');
    expect(getChapterTitle('wangdao-os', 2)).toBe('第2章 进程与线程');
  });

  it('未知科目兜底到数据结构标题表', () => {
    expect(getChapterTitle('not-a-subject', 2)).toBe('第2章 线性表');
  });
});

describe('chapterTree getPdfUrl / getPdfFileName', () => {
  it('按科目返回对应 PDF URL（对齐页图文件名）', () => {
    expect(getPdfUrl('wangdao-structures')).toBe('/data/textbooks/数据结构.pdf');
    expect(getPdfUrl('wangdao-os')).toBe('/data/textbooks/操作系统.pdf');
    expect(getPdfUrl('wangdao-organization')).toBe('/data/textbooks/计算机组成原理.pdf');
    expect(getPdfUrl('wangdao-network')).toBe('/data/textbooks/计算机网络.pdf');
  });

  it('pdfIndex 越界回退到首文件', () => {
    expect(getPdfUrl('wangdao-structures', 99)).toBe(getPdfUrl('wangdao-structures', 0));
  });

  it('getPdfFileName 返回去前缀文件名', () => {
    expect(getPdfFileName('wangdao-os')).toBe('操作系统.pdf');
  });
});

describe('chapterTree computeSectionScrollProgress', () => {
  it('常规区间：按页码线性折算并夹取到 0~1', () => {
    const range = { pdfIndex: 0, startPage: 10, endPage: 20 };
    expect(computeSectionScrollProgress(range, 10)).toBe(0);
    expect(computeSectionScrollProgress(range, 15)).toBe(0.5);
    expect(computeSectionScrollProgress(range, 20)).toBe(1);
    // 越界夹取
    expect(computeSectionScrollProgress(range, 5)).toBe(0);
    expect(computeSectionScrollProgress(range, 99)).toBe(1);
  });

  it('区间塌缩为单页时进度视为 1（回归：组成原理 7.1 永远无法完成）', () => {
    // 真实数据：co 7.1「I/O系统概述」与 7.2「I/O接口」同为 301 页，
    // getSectionPageRange 返回 startPage === endPage。修复前此区间被
    // `endPage > startPage` 判否 → scrollProgress 恒为 undefined →
    // 落库 scrollPosition 恒为 0 → markAsCompletedIfEligible 的
    // `scrollPosition < 0.5` 恒成立 → 该小节永久停留在 reading。
    const section71 = getSectionNodes('wangdao-organization').find((n) => n.section === '7.1');
    expect(section71).toBeTruthy();
    const range = getSectionPageRange('wangdao-organization', section71!.id);
    expect(range).toBeTruthy();
    expect(range!.startPage).toBe(range!.endPage);
    expect(computeSectionScrollProgress(range!, range!.startPage)).toBe(1);
  });
});
