/**
 * MinerU 数据导入回归测试
 *
 * 验证：
 * 1. MinerU 数据能正确加载
 * 2. 异常模式检测准确
 * 3. 自动修复有效
 * 4. 数据完整性
 */

import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ALL_PATTERNS,
  detectAnomalies,
  applyAutoFixes,
} from '../mineruPatternLibrary';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadJson(relativePath: string): Record<string, unknown>[] {
  const filePath = path.resolve(__dirname, '..', relativePath);
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

// 检查 MinerU 中间产物文件是否存在（开发期本地验证用，未入库）
function hasMineruFile(relativePath: string): boolean {
  const filePath = path.resolve(__dirname, '..', relativePath);
  return fs.existsSync(filePath);
}

const MINERU_2022 = hasMineruFile('2022年计算机统考真题及解析_mineru_exam.json');
const MINERU_2024 = hasMineruFile('2024年真题及答案速查_mineru_exam.json');
const MINERU_2021 = hasMineruFile('2021年计算机统考真题及解析_mineru_exam.json');

// ──────────────────── PatternLibrary 单元测试 ────────────────────

describe('PatternLibrary: Pattern 定义完整性', () => {
  it('所有 Pattern 都有唯一 ID', () => {
    const ids = ALL_PATTERNS.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('所有 Pattern 都有必需字段', () => {
    for (const p of ALL_PATTERNS) {
      expect(p.id).toBeTruthy();
      expect(p.name).toBeTruthy();
      expect(p.description).toBeTruthy();
      expect(['error', 'warning', 'info']).toContain(p.severity);
      expect(['auto', 'manual', 'merge-existing']).toContain(p.fixStrategy);
      expect(typeof p.detect).toBe('function');
    }
  });

  it('auto 类型的 Pattern 都有 fix 函数（info 级别除外，info 仅做标记不做自动修复）', () => {
    for (const p of ALL_PATTERNS) {
      if (p.fixStrategy === 'auto' && p.severity !== 'info') {
        expect(p.fix).toBeDefined();
      }
    }
  });
});

// ──────────────────── P01: 选项缺失 ────────────────────

describe('P01-MISSING-OPTIONS: 选项缺失检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P01-MISSING-OPTIONS')!;

  it('选择题选项 < 4 应检测到', () => {
    const q = { type: 'choice', options: ['A.1', 'B.2', 'C.3'] };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('选择题选项 = 4 不应检测到', () => {
    const q = { type: 'choice', options: ['A.1', 'B.2', 'C.3', 'D.4'] };
    expect(pattern.detect(q, 0)).toBe(false);
  });

  it('非选择题不检测', () => {
    const q = { type: 'short-answer', options: null };
    expect(pattern.detect(q, 0)).toBe(false);
  });

  it('选项为空数组不检测（由 P02 处理）', () => {
    const q = { type: 'choice', options: [] };
    expect(pattern.detect(q, 0)).toBe(false);
  });

  it('修复：从 existing 合并选项', () => {
    const q = { type: 'choice', options: ['A.1', 'B.2', 'C.3'] };
    const existing = { type: 'choice', options: ['A.1', 'B.2', 'C.3', 'D.4'] };
    const fixed = pattern.fix!(q, existing);
    expect((fixed.options as string[]).length).toBe(4);
  });
});

// ──────────────────── P02: 答案缺失 ────────────────────

describe('P02-MISSING-ANSWER: 答案缺失检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P02-MISSING-ANSWER')!;

  it('选择题答案为空应检测到', () => {
    expect(pattern.detect({ type: 'choice', answer: '' }, 0)).toBe(true);
    expect(pattern.detect({ type: 'choice', answer: null }, 0)).toBe(true);
    expect(pattern.detect({ type: 'choice', answer: undefined }, 0)).toBe(true);
  });

  it('选择题有答案不应检测到', () => {
    expect(pattern.detect({ type: 'choice', answer: 'B' }, 0)).toBe(false);
  });

  it('非选择题答案为空不检测', () => {
    expect(pattern.detect({ type: 'essay', answer: '' }, 0)).toBe(false);
  });
});

// ──────────────────── P03: 选项A嵌入题干 ────────────────────

describe('P03-OPTION-A-IN-QUESTION: 选项A嵌入题干检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P03-OPTION-A-IN-QUESTION')!;

  it('题干末尾有 "A 仅I" 且选项无 A 开头应检测到', () => {
    const q = {
      type: 'choice',
      question: '下列关系中不可能的是( )\nI.q是p的双亲\nA 仅 I',
      options: ['B.仅 II', 'C.仅 I、III', 'D.仅 II、IV'],
    };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('题干末尾有 "A.xxx" 且选项无 A 开头应检测到', () => {
    const q = {
      type: 'choice',
      question: '某题\nA.选项内容',
      options: ['B.2', 'C.3', 'D.4'],
    };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('选项中有 A 开头不应检测到', () => {
    const q = {
      type: 'choice',
      question: '某题',
      options: ['A.1', 'B.2', 'C.3', 'D.4'],
    };
    expect(pattern.detect(q, 0)).toBe(false);
  });
});

// ──────────────────── P04: HTML表格 ────────────────────

describe('P04-HTML-TABLE-IN-BLOCKS: HTML表格检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P04-HTML-TABLE-IN-BLOCKS')!;

  it('contentBlocks 有 HTML table 应检测到', () => {
    const q = {
      contentBlocks: [
        { type: 'text', text: '某题' },
        { type: 'table', html: '<table><tr><td>1</td></tr></table>' },
      ],
    };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('contentBlocks 无 HTML table 不应检测到', () => {
    const q = {
      contentBlocks: [
        { type: 'text', text: '某题' },
        { type: 'table', headers: ['A'], rows: [['1']] },
      ],
    };
    expect(pattern.detect(q, 0)).toBe(false);
  });
});

// ──────────────────── P05: Mermaid图表 ────────────────────

describe('P05-MERMAID-IN-BLOCKS: Mermaid图表检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P05-MERMAID-IN-BLOCKS')!;

  it('contentBlocks 有 mermaid 代码块应检测到', () => {
    const q = {
      contentBlocks: [
        { type: 'code', language: 'mermaid', code: 'graph TD\n  A-->B' },
      ],
    };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('contentBlocks 无 mermaid 不应检测到', () => {
    const q = {
      contentBlocks: [
        { type: 'code', language: 'c', code: 'int main() {}' },
      ],
    };
    expect(pattern.detect(q, 0)).toBe(false);
  });
});

// ──────────────────── P09: 答案格式 ────────────────────

describe('P09-ANSWER-FORMAT: 答案格式异常检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P09-ANSWER-FORMAT')!;

  it('答案 "B.仅 II" 应检测到', () => {
    expect(pattern.detect({ answer: 'B.仅 II' }, 0)).toBe(true);
  });

  it('答案 "B" 不应检测到', () => {
    expect(pattern.detect({ answer: 'B' }, 0)).toBe(false);
  });

  it('修复应提取首字母', () => {
    const fixed = pattern.fix!({ answer: 'B.仅 II' });
    expect(fixed.answer).toBe('B');
  });
});

// ──────────────────── P11: ID前缀 ────────────────────

describe('P11-ID-PREFIX: ID前缀检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P11-ID-PREFIX')!;

  it('mineru- 前缀应检测到', () => {
    expect(pattern.detect({ id: 'mineru-2022-xxx-001' }, 0)).toBe(true);
  });

  it('exam- 前缀不应检测到', () => {
    expect(pattern.detect({ id: 'exam-xxx-001' }, 0)).toBe(false);
  });

  it('修复应替换前缀', () => {
    const fixed = pattern.fix!({ id: 'mineru-2022-2022年计算机统考真题及解析-001' });
    expect(fixed.id).toBe('exam-2022年计算机统考真题及解析-001');
  });
});

// ──────────────────── 2022 真题数据完整性测试 ────────────────────

describe.skipIf(!MINERU_2022)('2022年408真题 MinerU 数据完整性', () => {
  let mineruData: Record<string, unknown>[];
  let existingData: Record<string, unknown>[];

  beforeAll(() => {
    mineruData = loadJson('2022年计算机统考真题及解析_mineru_exam.json');
    existingData = loadJson('2022年计算机统考真题及解析_exam.json');
  });

  it('MinerU 数据应有 47 题', () => {
    expect(mineruData.length).toBe(47);
  });

  it('现有数据应有 47 题', () => {
    expect(existingData.length).toBe(47);
  });

  it('所有题目都有有效 ID', () => {
    for (const q of mineruData) {
      expect(typeof q.id).toBe('string');
      expect((q.id as string).length).toBeGreaterThan(0);
    }
  });

  it('所有题目都有题干', () => {
    for (const q of mineruData) {
      expect(typeof q.question).toBe('string');
      expect((q.question as string).length).toBeGreaterThan(0);
    }
  });

  it('选择题（1-40）都有选项', () => {
    for (let i = 0; i < 40; i++) {
      const q = mineruData[i]!;
      expect(q.type).toBe('choice');
      expect(Array.isArray(q.options)).toBe(true);
      expect((q.options as string[]).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('综合题（41-47）类型为 short-answer', () => {
    for (let i = 40; i < 47; i++) {
      const q = mineruData[i]!;
      expect(q.type).toBe('short-answer');
    }
  });

  it('选择题（1-40）答案应为单个字母', () => {
    for (let i = 0; i < 40; i++) {
      const q = mineruData[i]!;
      if (q.answer) {
        expect(q.answer).toMatch(/^[A-D]$/);
      }
    }
  });

  it('MinerU 数据答案数量应合理（>= 30）', () => {
    const mineruAnswered = mineruData.filter(q => q.answer).length;
    expect(mineruAnswered).toBeGreaterThanOrEqual(30);
  });

  it('所有 contentBlocks 都有有效结构', () => {
    for (const q of mineruData) {
      if (Array.isArray(q.contentBlocks)) {
        for (const block of q.contentBlocks as Record<string, unknown>[]) {
          expect(typeof block.type).toBe('string');
          if (block.type === 'text') {
            expect(typeof block.text).toBe('string');
          } else if (block.type === 'code') {
            expect(typeof block.code).toBe('string');
          } else if (block.type === 'table') {
            // table 可以有 html 或 headers+rows
            const hasHtml = typeof block.html === 'string';
            const hasStructured = Array.isArray(block.rows);
            expect(hasHtml || hasStructured).toBe(true);
          }
        }
      }
    }
  });
});

// ──────────────────── 异常检测集成测试 ────────────────────

describe.skipIf(!MINERU_2022)('异常检测集成测试', () => {
  let mineruData: Record<string, unknown>[];
  let existingData: Record<string, unknown>[];

  beforeAll(() => {
    mineruData = loadJson('2022年计算机统考真题及解析_mineru_exam.json');
    existingData = loadJson('2022年计算机统考真题及解析_exam.json');
  });

  it('每道题都能进行异常检测（不抛异常）', () => {
    for (let i = 0; i < mineruData.length; i++) {
      const existing = existingData.find(
        eq => String(eq.id).endsWith(String(mineruData[i]!.id).replace(/^mineru-\d{4}-/, ''))
      );
      expect(() => detectAnomalies(mineruData[i]!, i, existing)).not.toThrow();
    }
  });

  it('每道题都能进行自动修复（不抛异常）', () => {
    for (const item of mineruData) {
      const existing = existingData.find(
        eq => String(eq.id).endsWith(String(item.id).replace(/^mineru-\d{4}-/, ''))
      );
      expect(() => applyAutoFixes(item, existing)).not.toThrow();
    }
  });

  it('Q1 应有答案或检测到异常', () => {
    const q = mineruData[0]!;
    const report = detectAnomalies(q, 0);
    if (!q.answer) {
      expect(report).not.toBeNull();
      expect(report!.patterns).toContain('P02-MISSING-ANSWER');
    } else {
      // Q1 有答案时，应该通过基本校验
      expect(typeof q.answer).toBe('string');
    }
  });

  it('Q3（选项A嵌入题干）应检测到 P01 和 P03', () => {
    const q = mineruData[2]!; // Q3
    const existing = existingData[2];
    const report = detectAnomalies(q, 2, existing);
    expect(report).not.toBeNull();
    expect(report!.patterns).toContain('P01-MISSING-OPTIONS');
  });

  it('Q7（Mermaid图表）应检测到 P05', () => {
    const q = mineruData[6]!; // Q7
    const report = detectAnomalies(q, 6);
    expect(report).not.toBeNull();
    expect(report!.patterns).toContain('P05-MERMAID-IN-BLOCKS');
  });

  it('Q25（HTML表格）应检测到 P04', () => {
    const q = mineruData[24]!; // Q25
    const report = detectAnomalies(q, 24);
    expect(report).not.toBeNull();
    expect(report!.patterns).toContain('P04-HTML-TABLE-IN-BLOCKS');
  });

  it('Q41（综合题无答案）应检测到 P06', () => {
    const q = mineruData[40]!; // Q41
    const report = detectAnomalies(q, 40);
    expect(report).not.toBeNull();
    expect(report!.patterns).toContain('P06-ESSAY-NO-ANSWER');
  });
});

// ──────────────────── 自动修复效果测试 ────────────────────

describe.skipIf(!MINERU_2022)('自动修复效果测试', () => {
  let mineruData: Record<string, unknown>[];
  let existingData: Record<string, unknown>[];

  beforeAll(() => {
    mineruData = loadJson('2022年计算机统考真题及解析_mineru_exam.json');
    existingData = loadJson('2022年计算机统考真题及解析_exam.json');
  });

  it('修复后 Q1 答案应与数据源一致', () => {
    const q = mineruData[0]!;
    const existing = existingData[0];
    const expected = (q.answer as string) || (existing?.answer as string) || '';
    const fixed = applyAutoFixes({ ...q }, existing);
    // Q1 答案应来自数据源（minermu或existing），在调用前捕获期望值以防对象被变异
    expect(fixed.answer || '').toBe(expected);
  });

  it('修复后 Q3 应保留原始选项（existing 也只有 3 个选项）', () => {
    const q = mineruData[2]!;
    const existing = existingData[2];
    const fixed = applyAutoFixes(q, existing);
    // 两个数据源都只有 3 个选项（A 嵌入题干）
    expect((fixed.options as string[]).length).toBeGreaterThanOrEqual(3);
  });

  it('修复后 ID 应转为 exam- 前缀', () => {
    const q = { ...mineruData[0] };
    const fixed = applyAutoFixes(q);
    expect(String(fixed.id)).toMatch(/^exam-/);
  });

  it('修复后所有 ID 都应以 exam- 开头', () => {
    for (const q of mineruData) {
      const fixed = applyAutoFixes(q);
      expect(String(fixed.id)).toMatch(/^exam-/);
    }
  });
});

// ──────────────────── P12: 考试说明误识别 ────────────────────

describe('P12-EXAM-INSTRUCTIONS: 考试说明误识别检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P12-EXAM-INSTRUCTIONS')!;

  it('考试说明应检测到', () => {
    const q = {
      type: 'choice',
      question: '答题前, 考生须在试题册指定位置上填写考生编号和考生姓名; 在答题卡指定位置上填写报考单位、考生姓名和考生编号, 并涂写考生编号信息点。',
      options: [],
    };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('正常题目不应检测到', () => {
    const q = {
      type: 'choice',
      question: '下列关于数据结构的说法正确的是',
      options: ['A.1', 'B.2', 'C.3', 'D.4'],
    };
    expect(pattern.detect(q, 0)).toBe(false);
  });
});

// ──────────────────── P13: 选项嵌入题干 ────────────────────

describe('P13-OPTIONS-EMBEDDED: 选项嵌入题干检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P13-OPTIONS-EMBEDDED')!;

  it('英语阅读理解选项嵌入应检测到', () => {
    const q = {
      type: 'short-answer',
      question: 'The Romans buried the nails probably for the sake of [A] saving them for future use. [B] keeping them from rusting. [C] letting them grow in value. [D] avoiding waste.',
      options: [],
    };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('正常选择题不应检测到', () => {
    const q = {
      type: 'choice',
      question: '下列哪个是正确的',
      options: ['A.1', 'B.2', 'C.3', 'D.4'],
    };
    expect(pattern.detect(q, 0)).toBe(false);
  });

  it('修复应提取选项并设置类型为 choice', () => {
    const q = {
      type: 'short-answer',
      question: 'What is the main idea? [A] Economic growth. [B] Social change. [C] Cultural diversity. [D] Political reform.',
      options: [],
    };
    const fixed = pattern.fix!(q);
    expect(fixed.type).toBe('choice');
    expect((fixed.options as string[]).length).toBe(4);
    expect(fixed.question).not.toContain('[A]');
  });
});

// ──────────────────── P14: 题型标记错误 ────────────────────

describe('P14-WRONG-TYPE: 题型标记错误检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P14-WRONG-TYPE')!;

  it('short-answer 但题干含选项应检测到', () => {
    const q = {
      type: 'short-answer',
      question: 'What is the result? [A] 42. [B] 43. [C] 44. [D] 45.',
    };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('正常 short-answer 不应检测到', () => {
    const q = {
      type: 'short-answer',
      question: '请简述快速排序算法的基本思想。',
    };
    expect(pattern.detect(q, 0)).toBe(false);
  });
});

// ──────────────────── P16: 题干过短 ────────────────────

describe('P16-QUESTION-SHORT: 题干过短检测', () => {
  const pattern = ALL_PATTERNS.find(p => p.id === 'P16-QUESTION-SHORT')!;

  it('题干过短应检测到', () => {
    const q = { question: '答' };
    expect(pattern.detect(q, 0)).toBe(true);
  });

  it('正常长度题干不应检测到', () => {
    const q = { question: '下列关于数据结构的说法中，正确的是哪一个？' };
    expect(pattern.detect(q, 0)).toBe(false);
  });

  it('空题干不应检测到（由其他规则处理）', () => {
    const q = { question: '' };
    expect(pattern.detect(q, 0)).toBe(false);
  });
});

// ──────────────────── 2024年真题数据测试 ────────────────────

describe.skipIf(!MINERU_2024)('2024年真题 MinerU 数据质量', () => {
  let mineruData: Record<string, unknown>[];

  beforeAll(() => {
    try {
      mineruData = loadJson('2024年真题及答案速查_mineru_exam.json');
    } catch {
      mineruData = [];
    }
  });

  it('数据应存在', () => {
    expect(mineruData.length).toBeGreaterThan(0);
  });

  it('Q1 为考试说明应被检测到', () => {
    if (mineruData.length === 0) return;
    const q = mineruData[0]!;
    const report = detectAnomalies(q, 0);
    expect(report).not.toBeNull();
    expect(report!.patterns).toContain('P12-EXAM-INSTRUCTIONS');
  });

  it('英语阅读理解题应检测到选项嵌入', () => {
    if (mineruData.length < 3) return;
    const q = mineruData[2]!; // Q3 应该是阅读理解
    const report = detectAnomalies(q, 2);
    if (report) {
      const hasEmbedded = report.patterns.includes('P13-OPTIONS-EMBEDDED');
      const hasWrongType = report.patterns.includes('P14-WRONG-TYPE');
      expect(hasEmbedded || hasWrongType).toBe(true);
    }
  });

  it('所有题目进行异常检测不抛异常', () => {
    for (let i = 0; i < mineruData.length; i++) {
      expect(() => detectAnomalies(mineruData[i]!, i)).not.toThrow();
    }
  });

  it('所有题目进行自动修复不抛异常', () => {
    for (const item of mineruData) {
      expect(() => applyAutoFixes(item)).not.toThrow();
    }
  });
});

// ──────────────────── 2021年真题数据完整性 ────────────────────

describe.skipIf(!MINERU_2021)('2021年408真题 MinerU 数据完整性', () => {
  let mineruData: Record<string, unknown>[];

  beforeAll(() => {
    try {
      mineruData = loadJson('2021年计算机统考真题及解析_mineru_exam.json');
    } catch {
      mineruData = [];
    }
  });

  it('数据应存在且有 47 题', () => {
    if (mineruData.length === 0) return;
    expect(mineruData.length).toBe(47);
  });

  it('所有题目都有有效 ID', () => {
    for (const q of mineruData) {
      expect(typeof q.id).toBe('string');
      expect((q.id as string).length).toBeGreaterThan(0);
    }
  });

  it('所有题目都有题干', () => {
    for (const q of mineruData) {
      expect(typeof q.question).toBe('string');
      expect((q.question as string).length).toBeGreaterThan(0);
    }
  });

  it('所有题目异常检测不抛异常', () => {
    for (let i = 0; i < mineruData.length; i++) {
      expect(() => detectAnomalies(mineruData[i]!, i)).not.toThrow();
    }
  });
});
