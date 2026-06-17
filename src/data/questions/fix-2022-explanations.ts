/**
 * 从 MinerU markdown 提取 2022 年真题简答题 (Q41-Q47) 的完整解析，
 * 修复 answer/explanation 重复问题，并清理 OCR 残留。
 *
 * 运行: npx tsx src/data/questions/fix-2022-explanations.ts
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const QUESTIONS_DIR = path.dirname(__filename);
const MINERU_MD = path.join(
  QUESTIONS_DIR,
  '2022年计算机统考真题及解析.pdf-613a4333-dc88-47a0-93c4-3aa93d8beac4',
  'MinerU_markdown_202606142326206_15c51c55.md',
);
const EXAM_JSON = path.join(QUESTIONS_DIR, '2022年计算机统考真题及解析_exam.json');

// ──────── OCR 清理规则 ────────

const OCR_CLEANUPS: [RegExp, string][] = [
  [/SqBiTNode\(/g, 'SqBiTNode['],
  [/SqBiTNode\[(\d+)\]/g, (_m, i) => `SqBiTNode[${i}]`],
  [/SaBiTNode/g, 'SqBiTNode'],
  [/SqBiTNodel/g, 'SqBiTNode['],
  [/SqBiTNodei/g, 'SqBiTNode[i'],
  [/SqBiTNode 2l\+2\]/g, 'SqBiTNode[2i+2]'],
  [/SqBiTNode\[2i\+I\]/g, 'SqBiTNode[2i+1]'],
  [/\(i-1\) ?\/21?\]/g, '(i-1)/2]'],
  [/\(i-1\) ?\/2\]/g, '(i-1)/2]'],
  [/pmax\[2i\+l\]/g, 'pmax[2i+1]'],
  [/pmin\(2i\+I\]/g, 'pmin[2i+1]'],
  [/pmin\[2i\+I\]/g, 'pmin[2i+1]'],
  [/SqBiTNode 日\]/g, 'SqBiTNode[i]'],
  [/SaBiTNodel2i1\]/g, 'SqBiTNode[2i+1]'],
  [/堆基字/g, '堆基本思想'],
  [/2=16/g, '2^4=16'],
  [/rsd来自/g, 'rs和rd来自'],
  [/逻排表达式/g, '逻辑表达式'],
  [/\$\\lvert/g, '$'],
  [/\$ \[/g, '$\\left['],
  [/\\cong/g, '\\approx'],
  [/\| 5 \+/g, '5 + '],
  [/8 \. 33 \/ 2 \+ 8 \. 3 \/ 500/g, '8.33/2 + 8.33/500'],
  [/子段/g, '字段'],
  [/二又树/g, '二叉树'],
  [/二又搜索树/g, '二叉搜索树'],
  [/coursel/g, 'course1'],
];

function cleanOcr(text: string): string {
  let s = text;
  for (const [pattern, replacement] of OCR_CLEANUPS) {
    s = s.replace(pattern, replacement);
  }
  return s;
}

// ──────── 从 MinerU markdown 提取 Q41-Q47 解析 ────────

function extractExplanations(md: string): Record<number, string> {
  const result: Record<number, string> = {};

  // 找到 "二、综合应用题" 答案部分的起始位置
  const answerSectionIdx = md.indexOf('## 二、综合应用题', md.indexOf('参考答案'));
  if (answerSectionIdx === -1) {
    console.error('找不到答案部分');
    return result;
  }

  const answerSection = md.substring(answerSectionIdx);

  // 按题号分割: "41.", "42.", ... "47."
  // 注意 Q43 的解析紧跟在 Q42 后面（没有独立的 "43." 标题）
  const questionPatterns = [
    { num: 41, regex: /41\.\s*\[解法一\]/ },
    { num: 42, regex: /42\.\s*\[解法一\]/ },
    { num: 43, regex: null }, // Q43 紧跟在 Q42 后面
    { num: 44, regex: /44\.\s*（1）/ },
    { num: 45, regex: /45\.\s*（1）/ },
    { num: 46, regex: /46\.\s*\n/ },
    { num: 47, regex: /47\.\s*（1）/ },
  ];

  // 找到每个题号的位置
  const positions: { num: number; start: number }[] = [];
  for (const p of questionPatterns) {
    if (p.regex) {
      const match = answerSection.match(p.regex);
      if (match) {
        positions.push({ num: p.num, start: answerSectionIdx + match.index! });
      }
    }
  }

  // Q43 没有独立标题，找到它在 Q42 结束后、Q44 开始前的位置
  // Q43 的解析以 "$\mathrm { S F }" 开头（line 629）
  const q42Pos = positions.find(p => p.num === 42);
  const q44Pos = positions.find(p => p.num === 44);
  if (q42Pos && q44Pos) {
    // 在 answerSection 中搜索 Q43 开始标记（LaTeX 中的 S F 或 \mathrm { S F }）
    const localQ42 = q42Pos.start - answerSectionIdx;
    const localQ44 = q44Pos.start - answerSectionIdx;
    // MinerU LaTeX 格式: $\mathrm { S F }$ 或 $\mathrm{S F}$
    const localSf = answerSection.indexOf('S F', localQ42);
    if (localSf >= 0 && localSf < localQ44) {
      positions.push({ num: 43, start: answerSectionIdx + localSf });
    }
  }

  // 排序
  positions.sort((a, b) => a.start - b.start);

  // 提取每道题的解析文本
  for (let i = 0; i < positions.length; i++) {
    const start = positions[i].start;
    const end = i + 1 < positions.length ? positions[i + 1].start : md.length;
    let text = md.substring(start, end).trim();

    // 清理首行的题号标记
    text = text.replace(/^\d+\.\s*(\[解法一\]\s*)?/, '').trim();
    // 清理 "[解法二]" 标记但保留内容
    text = text.replace(/\[解法二\]\s*/g, '\n[解法二] ');

    // OCR 清理
    text = cleanOcr(text);

    result[positions[i].num] = text;
  }

  return result;
}

// ──────── 主流程 ────────

function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  修复 2022 年真题简答题解析');
  console.log('═══════════════════════════════════════════════════════════\n');

  // 读取 MinerU markdown
  const md = fs.readFileSync(MINERU_MD, 'utf-8');
  console.log(`MinerU markdown: ${md.length} 字符`);

  // 提取 Q41-Q47 解析
  const explanations = extractExplanations(md);

  for (const [num, text] of Object.entries(explanations)) {
    console.log(`\nQ${num} 解析 (${text.length} 字符):`);
    console.log(`  前80字: ${text.substring(0, 80)}...`);
    console.log(`  后80字: ...${text.substring(text.length - 80)}`);
  }

  // 读取现有 exam JSON
  const examData = JSON.parse(fs.readFileSync(EXAM_JSON, 'utf-8')) as Record<string, unknown>[];

  // 更新 Q41-Q47
  let updatedCount = 0;
  for (let i = 40; i < 47; i++) {
    const q = examData[i];
    const num = i + 1;
    const newExplanation = explanations[num];

    if (!newExplanation) {
      console.log(`\n⚠️ Q${num}: 未从 MinerU 提取到解析，跳过`);
      continue;
    }

    const oldExplanation = String(q.explanation || '');
    const oldAnswer = String(q.answer || '');

    // 对于简答题，answer 放精简版（第一段或前200字），explanation 放完整版
    // 但如果 answer 已经比 explanation 长，说明之前是复制的，需要重新分离
    if (oldAnswer === oldExplanation || oldAnswer.length > 200) {
      // answer 取解析的前 1/3 或前 200 字（取较短者）作为摘要
      const summaryEnd = Math.min(200, Math.floor(newExplanation.length / 3));
      const summary = newExplanation.substring(0, summaryEnd).trim();
      // 找到一个自然断点
      const lastNewline = summary.lastIndexOf('\n');
      const answerText = lastNewline > 100 ? summary.substring(0, lastNewline) : summary;

      q.answer = answerText;
      q.explanation = newExplanation;
      updatedCount++;
      console.log(`\n✅ Q${num}: 已更新 (answer: ${answerText.length}字, explanation: ${newExplanation.length}字)`);
    } else {
      console.log(`\n⏭️ Q${num}: answer/explanation 已分离，仅更新 explanation`);
      q.explanation = newExplanation;
      updatedCount++;
    }
  }

  // 写回 JSON
  fs.writeFileSync(EXAM_JSON, JSON.stringify(examData, null, 2), 'utf-8');
  console.log(`\n═══════════════════════════════════════════════════════════`);
  console.log(`  完成: 更新了 ${updatedCount}/7 道简答题的解析`);
  console.log(`  文件: ${EXAM_JSON}`);
  console.log(`═══════════════════════════════════════════════════════════`);
}

main();
