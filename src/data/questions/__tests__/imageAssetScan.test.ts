/**
 * 图片资产完整性检测函数测试
 *
 * 背景：2013 卷导入时图片整体错位（每题各挂了别人的图），
 * 这里验证三类检测：题干缺图 / 孤儿文件 / 同内容不同名。
 */
import { describe, it, expect } from 'vitest';
import {
  detectMissingFigures,
  collectReferencedImageFiles,
  findOrphanImageFiles,
  detectDuplicateImageContent,
} from '../mineruPatternLibrary';

describe('detectMissingFigures（题干提及图但无图）', () => {
  it('题干说"如下图"且无内嵌 img、无 relatedImages → 检出', () => {
    const anomalies = detectMissingFigures([
      { id: 'q-1', question: '若对如下无向图进行遍历，则不是广度优先遍历序列的是（）。' },
    ]);
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toMatchObject({ type: 'missing-figure', questionId: 'q-1' });
  });

  it('有内嵌 <img> 或 relatedImages → 不检出', () => {
    const anomalies = detectMissingFigures([
      { id: 'q-2', question: '如下图所示的网络拓扑，<img src="/data/exams/exam-408-2013/imgs/img_q47_1.jpg" />' },
      { id: 'q-3', question: '如下图所示的电路', relatedImages: ['/data/exams/exam-408-2013/imgs/img_q4_10.jpg'] },
    ]);
    expect(anomalies).toHaveLength(0);
  });

  it('题干未提及图 → 不检出', () => {
    const anomalies = detectMissingFigures([{ id: 'q-4', question: '下列说法正确的是（）。' }]);
    expect(anomalies).toHaveLength(0);
  });
});

describe('collectReferencedImageFiles + findOrphanImageFiles', () => {
  it('从题干/答案/解析/relatedImages 收集引用，孤儿 = 目录文件 − 被引用', () => {
    const questions = [
      {
        id: 'q-1',
        question: '如下图 <img src="/data/exams/exam-408-2013/imgs/img_q8_1.jpg" /> 所示',
        answer: 'A',
        explanation: '参考 <img src="/data/exams/exam-408-2013/imgs/img_q27_1.jpg" />',
        relatedImages: ['/data/exams/exam-408-2013/imgs/img_q4_10.jpg'],
      },
    ];
    const referenced = collectReferencedImageFiles(questions);
    expect(referenced.has('img_q8_1.jpg')).toBe(true);
    expect(referenced.has('img_q27_1.jpg')).toBe(true);
    expect(referenced.has('img_q4_10.jpg')).toBe(true);

    const orphans = findOrphanImageFiles(
      ['img_q8_1.jpg', 'img_q27_1.jpg', 'img_q4_10.jpg', 'img_orphan.jpg'],
      referenced,
    );
    expect(orphans).toEqual(['img_orphan.jpg']);
  });
});

describe('detectDuplicateImageContent（同内容不同名）', () => {
  it('不同文件名相同 md5 → 检出一组', () => {
    const anomalies = detectDuplicateImageContent(
      new Map([
        ['img_a.jpg', 'hash-1'],
        ['img_b.jpg', 'hash-1'],
        ['img_c.jpg', 'hash-2'],
      ]),
    );
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]!.type).toBe('duplicate-content');
    expect(anomalies[0]!.detail).toContain('img_a.jpg');
    expect(anomalies[0]!.detail).toContain('img_b.jpg');
  });

  it('无重复 → 空数组', () => {
    expect(detectDuplicateImageContent(new Map([['img_a.jpg', 'h1']]))).toEqual([]);
  });
});
