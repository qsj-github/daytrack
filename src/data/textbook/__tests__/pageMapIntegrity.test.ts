import { describe, it, expect } from 'vitest';
import { getSectionNodes, getNodePdfLocation, getChaptersByNumber } from '../chapterTree';
import dsMap from '@/data/textbook/ds_pdf_page_map.json';
import osMap from '@/data/textbook/os_pdf_page_map.json';
import coMap from '@/data/textbook/co_pdf_page_map.json';
import networkMap from '@/data/textbook/network_pdf_page_map.json';

const SUBJECTS = [
  { id: 'wangdao-structures', label: '数据结构', map: dsMap },
  { id: 'wangdao-os', label: '操作系统', map: osMap },
  { id: 'wangdao-organization', label: '组成原理', map: coMap },
  { id: 'wangdao-network', label: '计算机网络', map: networkMap },
] as const;

describe('页图完整性：目录每个小节都能跳转到合法页', () => {
  it('每个目录小节都能解析到某页（或回退到所属章节页）', () => {
    for (const s of SUBJECTS) {
      const nodes = getSectionNodes(s.id);
      expect(nodes.length).toBeGreaterThan(0);
      for (const n of nodes) {
        const loc = getNodePdfLocation(s.id, n.id);
        expect(loc, `${s.label} 小节 ${n.section} 无任何页码映射`).toBeDefined();
      }
    }
  });

  it('解析出的页号须落在所属 PDF 文件 [startPage, endPage] 内且非负', () => {
    for (const s of SUBJECTS) {
      const startPage = s.map.pdfFiles[0]?.startPage ?? 1;
      const endPage = s.map.pdfFiles[0]?.endPage ?? Number.MAX_SAFE_INTEGER;
      for (const n of getSectionNodes(s.id)) {
        const loc = getNodePdfLocation(s.id, n.id);
        expect(loc, `${s.label} 小节 ${n.section} 无页码`).toBeDefined();
        expect(loc!.pdfIndex).toBeGreaterThanOrEqual(0);
        expect(loc!.page, `${s.label} ${n.section} 页号`).toBeGreaterThanOrEqual(startPage);
        expect(loc!.page, `${s.label} ${n.section} 页号超出文件末页`).toBeLessThanOrEqual(endPage);
      }
    }
  });

  it('同一章内各小节页码单调不减', () => {
    for (const s of SUBJECTS) {
      const byNumber = getChaptersByNumber(s.id);
      for (const [num, sections] of byNumber) {
        const pages = sections
          .map((n) => getNodePdfLocation(s.id, n.id)?.page)
          .filter((p): p is number => typeof p === 'number');
        let prev: number | undefined;
        for (const p of pages) {
          if (prev !== undefined) {
            expect(p, `${s.label} 章${num} 页码倒退`).toBeGreaterThanOrEqual(prev);
          }
          prev = p;
        }
      }
    }
  });

  it('每科当前恰好 1 个 PDF 文件（锁定单文件假设，多文件时须同步更新 viewer 逻辑）', () => {
    for (const s of SUBJECTS) {
      expect(s.map.pdfFiles.length, `${s.label} pdfFiles 数量`).toBe(1);
    }
  });

  it('章节页码(map)不晚于其首个小节页码', () => {
    for (const s of SUBJECTS) {
      const chapterEntries = Object.entries(s.map.chapterPageMap ?? {});
      for (const [num, entry] of chapterEntries) {
        const chapterPage = entry?.page;
        if (typeof chapterPage !== 'number') continue;
        const sections = getChaptersByNumber(s.id).get(Number(num)) ?? [];
        const firstSectionPage = sections
          .map((n) => getNodePdfLocation(s.id, n.id)?.page)
          .find((p): p is number => typeof p === 'number');
        if (firstSectionPage !== undefined) {
          expect(chapterPage, `${s.label} 章${num} 章节页晚于小节页`).toBeLessThanOrEqual(firstSectionPage);
        }
      }
    }
  });
});