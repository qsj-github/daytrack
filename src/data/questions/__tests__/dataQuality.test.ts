/**
 * 题库数据质量门禁（防回归）
 *
 * 固化 2026-08 全库审查发现的问题类别，防止新导入的试卷再次引入同类缺陷：
 * 1. 选择题结构完整性：选项 ≥ 2 且 answer 必须是选项首字母之一（status=needs_review 的题豁免）
 * 2. 公式定界符配平：任意文本字段中 $ / $$ 必须配对（奇数个会把正文吞进公式）
 * 3. 无 Markdown 标记残留（行首 ## 小节标题会按字面显示）
 * 4. 无广告/水印文本（公众号引流、[QR Code] OCR 残留）
 * 5. 无模板列表残留（行首 "- 真题精解" 等）
 * 6. 内联 <img> 引用的本地图片必须存在（防破图）
 * 7. 题目 id 同卷内唯一（id 关联练习记录，重复会污染判分/复习）
 * 8. 主观题必须有非空字符串 answer（needs_review 豁免）——2026-09 曾发生
 *    大题 answer 被写成 [] 入库（提交信息与实际改动不符），自评面板无答案可对照
 * 9. 文本字段必须为 string 或 null/undefined——数组/数字/对象既渲染崩溃
 *    （renderMathHtml 收到非字符串抛 TypeError）也会绕过 falsy 兜底判断
 */

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.resolve(DATA_DIR, '..', '..', '..', 'public');

interface RawQuestion {
  id: string;
  type?: string;
  question?: string;
  options?: string[] | null;
  answer?: string | null;
  explanation?: string | null;
  passage?: string | null;
  status?: string;
  [key: string]: unknown;
}

const SUBJECTIVE_TYPES = ['essay', 'short-answer', 'translation', 'writing'];

const EXAM_FILES = fs
  .readdirSync(DATA_DIR)
  .filter((f) => f.endsWith('_exam.json'))
  .sort();

const ALL_FIELDS = ['question', 'answer', 'explanation', 'passage'] as const;

function dollarParity(s: string): { dd: number; singles: number } {
  const cleaned = s.replace(/\\\$/g, '');
  const dd = (cleaned.match(/\$\$/g) || []).length;
  const singles = (cleaned.replace(/\$\$/g, '').match(/\$/g) || []).length;
  return { dd, singles };
}

describe('question bank data quality gate', () => {
  it('exam JSON files should exist', () => {
    expect(EXAM_FILES.length).toBeGreaterThan(30);
  });

  for (const file of EXAM_FILES) {
    describe(file, () => {
      const raw = fs.readFileSync(path.join(DATA_DIR, file), 'utf8');
      const parsed = JSON.parse(raw);
      const questions: RawQuestion[] = Array.isArray(parsed) ? parsed : (parsed.questions || []);

      it('should have unique question ids', () => {
        const ids = new Set<string>();
        const dupes: string[] = [];
        for (const q of questions) {
          if (ids.has(q.id)) dupes.push(q.id);
          ids.add(q.id);
        }
        expect(dupes).toEqual([]);
      });

      it('choice questions should have valid options and answer', () => {
        const broken: string[] = [];
        for (const q of questions) {
          if (q.type !== 'choice') continue;
          if (q.status === 'needs_review') continue; // 已标记待人工复核的题豁免
          const opts = (q.options || []).map(String);
          const letters = opts
            .map((o) => (o.match(/^\s*([A-Z])/) || [])[1])
            .filter(Boolean) as string[];
          const answer = String(q.answer ?? '').trim();
          if (opts.length < 2) broken.push(`${q.id}: options=${opts.length}`);
          else if (!answer) broken.push(`${q.id}: empty answer`);
          else if (letters.length > 0 && !letters.includes(answer.charAt(0))) {
            broken.push(`${q.id}: answer "${answer.slice(0, 10)}" not in [${letters.join(',')}]`);
          }
        }
        expect(broken).toEqual([]);
      });

      it('subjective questions should have non-empty string answer (needs_review exempt)', () => {
        const broken: string[] = [];
        for (const q of questions) {
          if (!SUBJECTIVE_TYPES.includes(q.type ?? '')) continue;
          if (q.status === 'needs_review') continue; // 已标记待人工复核的题豁免
          if (typeof q.answer !== 'string' || !q.answer.trim()) {
            broken.push(`${q.id}: ${typeof q.answer}`);
          }
        }
        expect(broken).toEqual([]);
      });

      it('text fields must be string or null (arrays/numbers/objects rejected)', () => {
        const bad: string[] = [];
        for (const q of questions) {
          for (const field of ALL_FIELDS) {
            const v = q[field];
            if (v !== null && v !== undefined && typeof v !== 'string') {
              bad.push(`${q.id}.${field}: ${Array.isArray(v) ? 'array' : typeof v}`);
            }
          }
        }
        expect(bad).toEqual([]);
      });

      it('math delimiters should be balanced in all text fields', () => {
        const bad: string[] = [];
        for (const q of questions) {
          for (const field of ALL_FIELDS) {
            const s = q[field];
            if (typeof s !== 'string' || !s) continue;
            const { dd, singles } = dollarParity(s);
            if (dd % 2 === 1) bad.push(`${q.id}.${field}: odd count of $$ (${dd})`);
            else if (singles % 2 === 1) bad.push(`${q.id}.${field}: odd count of $ (${singles})`);
          }
        }
        expect(bad).toEqual([]);
      });

      it('should not contain markdown heading residue', () => {
        const bad: string[] = [];
        for (const q of questions) {
          for (const field of ALL_FIELDS) {
            const s = q[field];
            if (typeof s !== 'string' || !s) continue;
            if (/(^|\n)#{1,4} \S/.test(s)) bad.push(`${q.id}.${field}`);
          }
        }
        expect(bad).toEqual([]);
      });

      it('should not contain ad/watermark text', () => {
        const bad: string[] = [];
        const AD = /(南山采菊花|关注公众号.*网盘群|免费网盘群|无水印\s*PDF|\[QR ?Code\])/;
        for (const q of questions) {
          for (const field of ALL_FIELDS) {
            const s = q[field];
            if (typeof s === 'string' && AD.test(s)) bad.push(`${q.id}.${field}`);
          }
        }
        expect(bad).toEqual([]);
      });

      it('should not contain template list residue', () => {
        const bad: string[] = [];
        for (const q of questions) {
          for (const field of ALL_FIELDS) {
            const s = q[field];
            if (typeof s !== 'string') continue;
            if (/(^|\n)- (真题精解|经典搭配|词汇注释与难句分析)\s*(\n|$)/.test(s)) {
              bad.push(`${q.id}.${field}`);
            }
          }
        }
        expect(bad).toEqual([]);
      });

      it('inline <img> references should point to existing files', () => {
        const missing: string[] = [];
        for (const q of questions) {
          for (const field of ALL_FIELDS) {
            const s = q[field];
            if (typeof s !== 'string') continue;
            for (const m of s.matchAll(/<img[^>]*src="(\/[^"]+)"[^>]*>/g)) {
              const src = m[1]!;
              if (!fs.existsSync(path.join(PUBLIC_DIR, src))) {
                missing.push(`${q.id}.${field}: ${src}`);
              }
            }
          }
        }
        expect(missing).toEqual([]);
      });
    });
  }
});
