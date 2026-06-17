/**
 * 批量导入 2009-2015 年 408 真题 (v3 修正版)
 * 根因: 解析器提前停止 + 答案表格 + 简答题解析
 */
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const QDIR = path.dirname(__filename);

const YEARS = [
  { y: 2009, dir: '2009年计算机统考真题及解析.pdf-bf347986-3d5a-4c4b-a7fa-505faea3765e', md: 'MinerU_markdown_202606171415400_da2cf33b.md', label: '2009年计算机统考真题及解析' },
  { y: 2010, dir: '2010年计算机统考真题及解析.pdf-49d36505-e9bc-4a4e-a1ce-bfaa0cb1f6e8', md: 'MinerU_markdown_202606171415764_6126bd23.md', label: '2010年计算机统考真题及解析' },
  { y: 2011, dir: '2011年计算机统考真题及解析.pdf-324f4f85-290f-4c76-bcb8-674e352a2407', md: 'MinerU_markdown_202606171415343_9dadec19.md', label: '2011年计算机统考真题及解析' },
  { y: 2012, dir: '2012年计算机统考真题及解析.pdf-f53d0577-6242-4610-9302-4a5088e56e54', md: 'MinerU_markdown_202606171415790_f924f925.md', label: '2012年计算机统考真题及解析' },
  { y: 2013, dir: '2013年计算机统考真题及解析.pdf-c902d8b8-7772-4dfe-a84e-5e8ce3074fbc', md: 'MinerU_markdown_202606171415388_28eaec1c.md', label: '2013年计算机统考真题及解析' },
  { y: 2014, dir: '2014年计算机统考真题及解析.pdf-309eeee1-f41f-4311-856e-2b4e8ede9044', md: 'MinerU_markdown_202606171415460_f2bea455.md', label: '2014年计算机统考真题及解析' },
  { y: 2015, dir: '2015年计算机统考真题及解析.pdf-47283d60-fff3-40ad-9230-f558416a27c9', md: 'MinerU_markdown_202606171415806_b4923cb7.md', label: '2015年计算机统考真题及解析' },
  { y: 2016, dir: '2016年计算机统考真题及解析.pdf-2d6025e0-051c-480b-bd04-c28c1680b59e', md: null as any, label: '2016年计算机统考真题及解析' },
  { y: 2017, dir: '2017年计算机统考真题及解析.pdf-720546b9-a957-4e3f-845f-c2b396fe7ce7', md: null as any, label: '2017年计算机统考真题及解析' },
  { y: 2018, dir: '2018年计算机统考真题及解析.pdf-9faec9a1-09be-479b-873a-9686ca54c52c', md: null as any, label: '2018年计算机统考真题及解析' },
  { y: 2019, dir: '2019年计算机统考真题及解析.pdf-e56244a0-d3be-4bf4-816a-9083f2c5afa3', md: null as any, label: '2019年计算机统考真题及解析' },
  { y: 2020, dir: '2020年计算机统考真题及解析.pdf-3accb36d-c267-442d-8268-618b4c3c28d3', md: null as any, label: '2020年计算机统考真题及解析' },
];

function findJson(dir: string): string | null {
  const files = fs.readdirSync(path.join(QDIR, dir));
  const f = files.find(x => x.endsWith('_content_list.json') && !x.includes('v2'));
  return f ? path.join(QDIR, dir, f) : null;
}

function extractExpl(jsonPath: string): Map<number, string> {
  const result = new Map<number, string>();
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as any[];
  const re = /(\d+)\s*[.．]\s*(?:解析|解答|答案|【参考答案】)[：:]?/;
  let qNum = 0, buf = '';
  for (const item of data) {
    const t = item.text || '';
    if (re.test(t)) {
      if (qNum > 0 && buf.trim()) result.set(qNum, buf.trim());
      const m = t.match(re)!; qNum = parseInt(m[1]); buf = t.replace(re, '');
    } else if (qNum > 0 && t.trim()) { buf += '\n' + t; }
  }
  if (qNum > 0 && buf.trim()) result.set(qNum, buf.trim());
  return result;
}

function extractAnswerTable(md: string): Map<number, string> {
  const answers = new Map<number, string>();
  const idx = md.indexOf('参考答案');
  if (idx < 0) return answers;
  const after = md.substring(idx);
  for (const t of [...after.matchAll(/<table>[\s\S]*?<\/table>/g)]) {
    const re = /<td>\s*(\d+)\.\s*<\/td>\s*<td>\s*([A-D])\s*<\/td>/g;
    let m; while ((m = re.exec(t[0])) !== null) answers.set(parseInt(m[1]), m[2]);
  }
  // 兼容: N.【参考答案】X 格式
  const lineRe = /(\d+)[.．]【参考答案】\s*([A-D])/g;
  let lm;
  while ((lm = lineRe.exec(after)) !== null) {
    answers.set(parseInt(lm[1]), lm[2]);
  }
  return answers;
}

function extractEssayExpl(md: string): Map<number, string> {
  const result = new Map<number, string>();
  // 只在"参考答案"之后的解答段落中提取简答题(41-47)
  const idx = md.indexOf('参考答案');
  if (idx < 0) return result;
  const after = md.substring(idx);
  // 兼容: ## N. 解答: 和 N.【答案解析】
  const sections = after.split(/(?:^|\n)(?:##?\s*)?(\d+)\s*[.．]\s*(?:解答|解析|答案|【答案解析】|【参考答案】)[：:]?\s*\n/);
  for (let i = 1; i < sections.length; i += 2) {
    const qNum = parseInt(sections[i]);
    const content = (sections[i + 1] || '').trim();
    if (qNum >= 41 && qNum <= 47 && content) result.set(qNum, content);
  }
  return result;
}

function extractLetter(expl: string): string | null {
  for (const p of [/答案选\s*([A-D])/, /故选\s*([A-D])/, /应选\s*([A-D])/, /选\s*([A-D])(?:\s|$|。|，)/, /答案为\s*([A-D])/, /正确答案是\s*([A-D])/, /正确选项[是为]\s*([A-D])/]) {
    const m = expl.match(p); if (m) return m[1];
  }
  return null;
}

/** 核心: 先定位所有题号行, 再按行区间解析每题 */
function parseMd(md: string, year: number): Array<Record<string, unknown>> {
  const lines = md.split('\n');

  // Step 1: 找到所有题号行的位置
  const qPositions: { line: number; num: number; isEssay: boolean }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    // 选择题: 1. xxx 或 16.某xxx (无空格)
    const m1 = l.match(/^(\d+)[.．]\s+(.+)/);
    // 选择题无空格: 16.某xxx
    const m1b = l.match(/^(\d+)[.．]([^\s（\uff08A-D])/);
    // 简答题: 41.（10分）xxx
    const m2 = l.match(/^(\d+)[.．](?:\（|\()/);
    const m = m1 || m1b || m2;
    if (!m) continue;
    const n = parseInt(m[1]);
    if (n < 1 || n > 47) continue;
    // 过滤考试说明噪音
    if (/答题前|考生须在|考试结束|选择题的答案必须|填写部分|书写部分必须|试卷条形码|以下信息考生/.test(l)) continue;
    if (/答题前|考生须在|考试结束|选择题的答案必须/.test(l)) continue;
    qPositions.push({ line: i, num: n, isEssay: n > 40 });
  }

  // Step 2: 按区间解析每题, 但只保留 1-40(选择) + 41-47(简答)
  const qs: Array<Record<string, unknown>> = [];
  for (let qi = 0; qi < qPositions.length; qi++) {
    const pos = qPositions[qi];
    // 只处理 1-47 范围内的题号
    if (pos.num < 1 || pos.num > 47) continue;
    // 跳过重复题号(保留第一个)
    if (qs.some(q => parseInt(String(q.id).match(/-(\d+)$/)?.[1] || '0') === pos.num)) continue;
    const nextPos = qPositions[qi + 1];
    const endLine = nextPos ? nextPos.line : lines.length;
    const isChoice = pos.num <= 40;

    // 提取题目文本(第一行)
    const firstLine = lines[pos.line].trim();
    let text = (firstLine.match(/^(\d+)[.．]\s*(.+)/) || [])[2] || firstLine;
    const opts: string[] = [];
    const imgs: string[] = [];

    // 从后续行提取选项和图片
    for (let i = pos.line + 1; i < endLine; i++) {
      const l = lines[i].trim();
      if (!l) continue;

      const o = l.match(/^([A-D])[.．]\s*(.*)/);
      if (o && isChoice) { opts.push(`${o[1]}. ${o[2]}`.trim()); continue; }

      const img = l.match(/!\[.*?\]\((images\/[^)]+)\)/);
      if (img) { imgs.push(img[1]); continue; }

      // 排除答案表格和解答段落标题
      if (/^#+\s*\d*\s*.*参考答案/.test(l)) break;
      if (/^#+\s*\d*\s*.*计算机学科专业基础综合/.test(l)) break;

      if (!l.startsWith('![')) text += '\n' + l;
    }

    qs.push({
      id: `mineru-${year}-${String(pos.num).padStart(2, '0')}`,
      type: isChoice ? 'choice' : 'essay',
      subject: '408计算机统考',
      chapter: `${year}年真题`,
      difficulty: 3, source: 'mineru',
      sourceLabel: `${year}年计算机统考真题及解析`,
      question: text.replace(/____/g, '（）').trim(),
      options: isChoice ? opts : null,
      answer: null,
      explanation: null,
      ...(imgs.length ? { images: imgs } : {}),
    });
  }
  return qs;
}

function toExamJson(qs: Array<Record<string, unknown>>, year: number) {
  return qs.map((q, idx) => {
    const eq: Record<string, unknown> = {
      id: `exam-${year}年计算机统考真题及解析-${String(idx + 1).padStart(3, '0')}`,
      type: q.type, question: q.question, options: q.options,
      answer: q.answer, explanation: q.explanation,
      relatedImages: [], subject: '408计算机统考',
      chapter: `${year}年真题`, difficulty: 3, imageStatus: 'no_image',
    };
    const imgs = (q as any).images as string[] | undefined;
    if (imgs?.length) {
      const dir = `/data/exams/exam-408-${year}/imgs`;
      eq.imageDir = dir;
      eq.relatedImages = imgs.map((_, i) => `${dir}/img_${year}_${String(i + 1).padStart(2, '0')}.jpg`);
      eq.question = (eq.question as string) + '\n\n' + (eq.relatedImages as string[]).map(s =>
        `<div style="text-align: center;"><img src="${s}" alt="Image" width="40%" /></div>`
      ).join('\n');
    }
    return eq;
  });
}

function copyImgs(year: number, dir: string, imgs: string[]) {
  const dest = path.join(QDIR, '..', '..', '..', 'public', 'data', 'exams', `exam-408-${year}`, 'imgs');
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  const src = path.join(QDIR, dir, 'images');
  imgs.forEach((img, i) => {
    const s = path.join(src, path.basename(img));
    const d = path.join(dest, `img_${year}_${String(i + 1).padStart(2, '0')}.jpg`);
    if (fs.existsSync(s) && !fs.existsSync(d)) fs.copyFileSync(s, d);
  });
}

function processYear(ey: typeof YEARS[0]) {
  console.log(`\n═══ ${ey.y} ═══`);
  // 自动发现MD文件
  let mdFile = ey.md;
  if (!mdFile) {
    const dirPath = path.join(QDIR, ey.dir);
    if (!fs.existsSync(dirPath)) { console.error('  ❌ Dir not found'); return; }
    const files = fs.readdirSync(dirPath);
    mdFile = files.find(f => f.startsWith('MinerU_markdown')) || null;
    if (!mdFile) { console.error('  ❌ MD not found'); return; }
  }
  const mdPath = path.join(QDIR, ey.dir, mdFile);
  if (!fs.existsSync(mdPath)) { console.error('  ❌ MD not found:', mdPath); return; }
  const md = fs.readFileSync(mdPath, 'utf-8');

  const qs = parseMd(md, ey.y);
  const choice = qs.filter(q => q.type === 'choice').length;
  const essay = qs.filter(q => q.type === 'essay').length;
  console.log(`  Questions: ${qs.length} (${choice} choice + ${essay} essay)`);

  // 答案表格
  const answerTable = extractAnswerTable(md);
  console.log(`  Answer table: ${answerTable.size}`);

  // 简答题解析
  const essayExpls = extractEssayExpl(md);
  console.log(`  Essay explanations: ${essayExpls.size}`);

  // JSON骨架: 选择题解析
  const jsonPath = findJson(ey.dir);
  let choiceExpls = new Map<number, string>();
  if (jsonPath) choiceExpls = extractExpl(jsonPath);
  console.log(`  Choice explanations: ${choiceExpls.size}`);

  // 合并
  let ansCount = 0;
  for (const q of qs) {
    const n = parseInt(String(q.id).match(/-(\d+)$/)?.[1] || '0');
    if (q.type === 'choice') {
      const a = answerTable.get(n);
      if (a) { q.answer = a; ansCount++; }
      const e = choiceExpls.get(n);
      if (e) q.explanation = e;
    }
    if (q.type === 'essay') {
      const e = essayExpls.get(n);
      if (e) { q.explanation = e; q.answer = e; ansCount++; }
    }
  }

  const imgs = [...new Set(qs.flatMap(q => (q as any).images || []))];
  if (imgs.length) copyImgs(ey.y, ey.dir, imgs);

  fs.writeFileSync(path.join(QDIR, `${ey.label}_mineru_exam.json`), JSON.stringify(qs, null, 2));
  fs.writeFileSync(path.join(QDIR, `${ey.label}_exam.json`), JSON.stringify(toExamJson(qs, ey.y), null, 2));

  const noAns = qs.filter(q => !q.answer).length;
  console.log(`  ✅ ${qs.length}题 | 选择${choice} 简答${essay} | 答案${ansCount} | 图片${imgs.length}${noAns ? ` | ⚠️${noAns}缺答案` : ''}`);
}

console.log('═══════════════════════════════════════════════════════════');
console.log('  2009-2015 v3 修正版导入');
console.log('═══════════════════════════════════════════════════════════');
YEARS.forEach(ey => { try { processYear(ey); } catch (e) { console.error(`❌ ${ey.y}:`, e); } });
console.log('\n═══════════════════════════════════════════════════════════\n  完成');
