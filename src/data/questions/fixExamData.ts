/**
 * fixExamData.ts — 修复 2022-2025 408 真题 JSON 数据
 *
 * 数据源：
 *  2022: 22年解析.pdf (MC+essay explanations) + 原始 full.md (answer table)
 *  2023: 23年408_23年参考答案_merged.pdf (MC+essay 全部数据)
 *  2024: 24年408_24年参考答案_merged.pdf (MC+essay 全部数据)
 *  2025: 25年408_merged.pdf (MC+essay 全部数据)
 *
 * ID格式: exam-XXXX年计算机统考真题及解析-NNN
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BASE = __dirname;

interface ExamQuestion {
  id: string;
  type: 'choice' | 'essay';
  question: string;
  options?: string[];
  answer: string | null;
  explanation: string | null;
  relatedImages?: string[];
  subject?: string;
  chapter?: string;
  difficulty?: number;
  imageStatus?: string;
  [key: string]: unknown;
}

function readJson(filePath: string): ExamQuestion[] {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function writeJson(filePath: string, data: ExamQuestion[]) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  console.log(`  ✓ Wrote ${data.length} entries to ${path.basename(filePath)}`);
}

function readMd(filePath: string): string {
  if (!fs.existsSync(filePath)) {
    console.log(`  ⚠ File not found: ${filePath}`);
    return '';
  }
  return fs.readFileSync(filePath, 'utf-8');
}

function getExamId(year: number, num: number): string {
  return `exam-${year}年计算机统考真题及解析-${String(num).padStart(3, '0')}`;
}

/** 去重：移除重复的 question 条目（保留第一个有内容的） */
function deduplicateQuestions(data: ExamQuestion[]): ExamQuestion[] {
  const seen = new Map<string, ExamQuestion>();
  const result: ExamQuestion[] = [];
  for (const q of data) {
    if (seen.has(q.id)) {
      const existing = seen.get(q.id)!;
      if ((!existing.answer && q.answer) || (!existing.explanation && q.explanation)) {
        const idx = result.indexOf(existing);
        if (idx >= 0) {
          result[idx] = q;
          seen.set(q.id, q);
        }
      }
      continue;
    }
    seen.set(q.id, q);
    result.push(q);
  }
  return result;
}

/**
 * 清理 blob 字段（不删除条目本身）
 * 仅清理 choice 题中明显异常的 blob（>1000 字符）
 * essay 题答案/解析通常较长，不清理
 */
function cleanBlobFields(data: ExamQuestion[]): ExamQuestion[] {
  return data.map(q => {
    if (q.type === 'choice') {
      if (q.answer && q.answer.length > 1000) {
        console.log(`  Cleaned blob answer from ${q.id} (${q.answer.length} chars)`);
        q.answer = null;
      }
      if (q.explanation && q.explanation.length > 1000) {
        console.log(`  Cleaned blob explanation from ${q.id} (${q.explanation.length} chars)`);
        q.explanation = null;
      }
    }
    return q;
  });
}

/** 确保有 Q41-Q47 essay 条目 */
function ensureEssayEntries(data: ExamQuestion[], year: number): ExamQuestion[] {
  const existingIds = new Set(data.map(q => q.id));
  const missing: ExamQuestion[] = [];
  for (let i = 41; i <= 47; i++) {
    const id = getExamId(year, i);
    if (!existingIds.has(id)) {
      missing.push({
        id,
        type: 'essay',
        question: '',
        answer: null,
        explanation: null,
      });
      console.log(`  Restored missing essay entry: ${id}`);
    }
  }
  return [...data, ...missing];
}

/** 确保有完整的 MC 条目 (Q1-Q40) */
function ensureMcEntries(data: ExamQuestion[], year: number): ExamQuestion[] {
  const existingIds = new Set(data.map(q => q.id));
  const missing: ExamQuestion[] = [];
  for (let i = 1; i <= 40; i++) {
    const id = getExamId(year, i);
    if (!existingIds.has(id)) {
      missing.push({
        id,
        type: 'choice',
        question: '',
        options: [],
        answer: null,
        explanation: null,
      });
      console.log(`  Restored missing MC entry: ${id}`);
    }
  }
  return [...data, ...missing];
}

/** 排序：choice 在前，essay 在后；各自按题号排序 */
function sortQuestions(data: ExamQuestion[]): ExamQuestion[] {
  return data.sort((a, b) => {
    const aType = a.type === 'choice' ? 0 : 1;
    const bType = b.type === 'choice' ? 0 : 1;
    if (aType !== bType) return aType - bType;
    const aNum = parseInt(a.id.split('-').pop()!);
    const bNum = parseInt(b.id.split('-').pop()!);
    return aNum - bNum;
  });
}

function getMcQuestions(data: ExamQuestion[]): ExamQuestion[] {
  return data.filter(q => q.type === 'choice').sort((a, b) => {
    return parseInt(a.id.split('-').pop()!) - parseInt(b.id.split('-').pop()!);
  });
}

function getEssayQuestions(data: ExamQuestion[]): ExamQuestion[] {
  return data.filter(q => q.type === 'essay').sort((a, b) => {
    return parseInt(a.id.split('-').pop()!) - parseInt(b.id.split('-').pop()!);
  });
}

// ==================== 解析器 ====================

interface ParsedQuestion {
  num: number;
  answer: string;
  explanation: string;
}

/**
 * 格式1: "N. X。【解析】explanation" (22年解析, 23年参考答案)
 * 答案字母和解析在同一行
 */
function parseMcFormat1(md: string): ParsedQuestion[] {
  const results: ParsedQuestion[] = [];
  // 找到参考答案区域中的 "## 一、单项选择题" 到 "## 二、综合应用题" 范围
  // 避免匹配到题目区域中的同名标题
  const answerSectionIdx = md.indexOf('参考答案');
  const mcHeaderIdx = md.indexOf('## 一、单项选择题', answerSectionIdx > 0 ? answerSectionIdx : 0);
  const essayHeaderIdx = mcHeaderIdx > 0 ? md.indexOf('## 二、综合应用题', mcHeaderIdx) : -1;
  const mcMd = (mcHeaderIdx > 0 && essayHeaderIdx > 0)
    ? md.substring(mcHeaderIdx, essayHeaderIdx)
    : md;
  // 匹配: "01. B。【解析】..." 直到下一个题
  const blocks = mcMd.split(/(?=^\d{1,2}\.\s*[A-D]\s*[。.])/m);
  for (const block of blocks) {
    const m = block.match(/^(\d{1,2})\.\s*([A-D])\s*[。.]\s*【解析】\s*([\s\S]*)/);
    if (m) {
      results.push({
        num: parseInt(m[1]),
        answer: m[2],
        explanation: m[3].trim()
      });
    }
  }
  return results;
}

/**
 * 格式2: "N.【参考答案】X" + "【解析】explanation" (24年/25年)
 * 答案和解析可能在不同行
 * 支持 "## N.【参考答案】X" 和 "N.【参考答案】X" 两种前缀
 */
function parseMcFormat2(md: string): ParsedQuestion[] {
  const results: ParsedQuestion[] = [];

  // 分割成块: 每个 "## N." 或 "N." 开头+【 为一个块
  const blocks = md.split(/(?=^(?:##\s*)?\d{1,2}\.\s*【)/m);

  for (const block of blocks) {
    // 提取答案 (支持 ## 前缀)
    const ansMatch = block.match(/^(?:##\s*)?(\d{1,2})\.\s*【参考答案】\s*([A-D])/);
    if (!ansMatch) continue;
    const num = parseInt(ansMatch[1]);
    const answer = ansMatch[2];

    // 提取解析
    const explMatch = block.match(/【解析】\s*([\s\S]*?)(?=\n(?:##\s*)?\d{1,2}\.\s*【|$)/);
    const explanation = explMatch ? explMatch[1].trim() : '';

    results.push({ num, answer, explanation });
  }

  return results;
}

/**
 * 格式3: 2025年格式 — `【参考答案】X` 无题号前缀
 * 题号在前面的题目行 "N、question text" 或 "N. question text" 中
 * 解析在 `【解析】` 后面
 */
function parseMcFormat3(md: string): ParsedQuestion[] {
  const results: ParsedQuestion[] = [];

  // 找到所有 "【参考答案】X" 的位置（支持 ## 前缀）
  const answerPattern = /(?:^|\n)(?:##[^\S\n]*)?【参考答案】\s*([A-D])\s*\n/g;
  let m;
  while ((m = answerPattern.exec(md)) !== null) {
    const answer = m[1];
    const answerPos = m.index;

    // 向前找最近的题号 (在题目行) — 支持 "N、", "N.", "## N.", "## N、" 格式
    const beforeText = md.substring(Math.max(0, answerPos - 3000), answerPos);
    const numMatches = [...beforeText.matchAll(/(?:^|\n)(?:##[^\S\n]*)?(\d{1,2})[、.]\s*[^\n]/g)];
    if (numMatches.length === 0) continue;
    const num = parseInt(numMatches[numMatches.length - 1][1]);
    if (num < 1 || num > 40) continue;

    // 向后找解析: "【解析】\nexplanation"
    const afterText = md.substring(answerPos + m[0].length);
    const explMatch = afterText.match(/^【解析】\s*\n([\s\S]*?)(?=\n(?:##[^\S\n]*)?\d{1,2}[、.]\s*[^\n]|\n(?:##[^\S\n]*)?【参考答案】|$)/);
    const explanation = explMatch ? explMatch[1].trim() : '';

    // 避免重复
    if (!results.find(r => r.num === num)) {
      results.push({ num, answer, explanation });
    }
  }

  return results.sort((a, b) => a.num - b.num);
}

/**
 * 解析 essay 部分: "## N.【解析】explanation"
 */
function parseEssaySection(md: string): Map<number, string> {
  const result = new Map<number, string>();
  const blocks = md.split(/(?=^##\s*\d{1,2}\.\s*【解析】)/m);
  for (const block of blocks) {
    const m = block.match(/^##\s*(\d{1,2})\.\s*【解析】\s*([\s\S]*)/);
    if (m) {
      const num = parseInt(m[1]);
      if (num >= 41 && num <= 47) {
        result.set(num, m[2].trim());
      }
    }
  }
  return result;
}

/**
 * 格式3简答解析: 2025年格式
 *
 * 2025 MinerU源的简答题(Q45-Q47)结构:
 * - Q45: 题目后有裸 `【参考答案】` 作为题内格式, 非section分隔符
 * - Q46: 题目后有内联 `【参考答案】(1) PCB...`
 * - Q47: 用 `## 【参考答案】` (带##前缀) 作为真正的section分隔符
 *
 * 策略: 按题号定位Q45-Q47, 在每个题目块内找第一个`【参考答案】`提取答案
 */
function parseEssaySectionFormat3(md: string): Map<number, string> {
  const result = new Map<number, string>();

  // 找最后一个 41 题匹配 (答案区, 非题干区) 作为简答题区域起点
  const allQ41 = [...md.matchAll(/\n41[.、(（]/g)];
  if (allQ41.length === 0) return result;
  const essayStart = allQ41[allQ41.length - 1].index!;
  const afterEssay = md.substring(essayStart);

  // 简答题题号: 45, 46, 47
  const essayNums = [45, 46, 47];

  // 找每个简答题的位置
  const qPositions: { num: number; pos: number }[] = [];
  for (const num of essayNums) {
    const m = afterEssay.match(new RegExp(`\\n${num}(?:[.、(（]|\\s)`));
    if (m && m.index !== undefined) {
      qPositions.push({ num, pos: m.index });
    }
  }
  qPositions.sort((a, b) => a.pos - b.pos);

  for (let i = 0; i < qPositions.length; i++) {
    const { num, pos } = qPositions[i];
    // 题目块: 从当前题号到下一个题号(或文件末尾)
    const blockEnd = i + 1 < qPositions.length ? qPositions[i + 1].pos : afterEssay.length;
    const block = afterEssay.substring(pos, blockEnd);

    // 在题目块内找第一个 `## 【参考答案】` 或 `【参考答案】` (含inline变体)
    const markerMatch = block.match(/【参考答案】/);
    if (!markerMatch || markerMatch.index === undefined) continue;

    const answerStart = markerMatch.index + markerMatch[0].length;
    const rawAnswer = block.substring(answerStart).trim();

    // 清理: 移除section头/解析标记, 保留子题号(## (1) 等)
    const cleanAnswer = rawAnswer
      .replace(/^##\s*【解析】\s*\n?/gm, '')
      .replace(/^##\s*\d{1,2}[.、]\s*[^\n]*\n?/gm, '')
      .replace(/^##\s+(?![\d(（])[^\n]+\n?/gm, '')
      .replace(/^##\s*$/gm, '')
      .trim();

    if (cleanAnswer) {
      result.set(num, cleanAnswer);
    }
  }

  return result;
}

/**
 * 从 HTML 表格提取答案 (2022 fallback)
 */
function extractAnswersFromHtml(md: string): Map<number, string> {
  const result = new Map<number, string>();
  const tables = md.match(/<table[\s\S]*?<\/table>/gi) || [];
  for (const table of tables) {
    const cellPattern = /(\d+)\.\s*([A-D])/g;
    let m;
    while ((m = cellPattern.exec(table)) !== null) {
      result.set(parseInt(m[1]), m[2]);
    }
  }
  return result;
}

// ==================== 2022 修复 ====================

function fix2022() {
  console.log('\n=== Fixing 2022 ===');
  const year = 2022;
  const jsonPath = path.join(BASE, '2022年计算机统考真题及解析_exam.json');
  const primaryMd = path.join(BASE, '22年解析.pdf-b1b49528-66b9-4d48-8502-0a788c1c0e01', 'full.md');
  const fallbackMd = path.join(BASE, '2022年计算机统考真题及解析.pdf-613a4333-dc88-47a0-93c4-3aa93d8beac4', 'full.md');

  let data = readJson(jsonPath);
  data = ensureEssayEntries(data, year);
  data = cleanBlobFields(data);

  // PRIMARY: 22年解析.pdf 有全部 MC 解析 (格式: "01. B.【解析】...")
  const primaryContent = readMd(primaryMd);
  const mcParsed = parseMcFormat1(primaryContent);
  console.log(`  MC parsed from 22年解析: ${mcParsed.length}`);

  // FALLBACK: 原始 full.md 有答案表
  const fallbackContent = readMd(fallbackMd);
  const answerMap = extractAnswersFromHtml(fallbackContent);
  console.log(`  Answers from fallback HTML: ${answerMap.size}`);

  // Essay 解析
  const essayExpl = parseEssaySection(primaryContent);
  console.log(`  Essay explanations: ${essayExpl.size}`);

  // 更新 MC
  const mcQuestions = getMcQuestions(data);
  for (let i = 0; i < mcQuestions.length; i++) {
    const q = mcQuestions[i];
    const qNum = i + 1;
    const parsed = mcParsed.find(p => p.num === qNum);
    if (parsed) {
      if (!q.answer) q.answer = parsed.answer;
      if (!q.explanation) q.explanation = parsed.explanation;
    } else {
      if (!q.answer && answerMap.has(qNum)) {
        q.answer = answerMap.get(qNum)!;
      }
    }
  }

  // 更新 essay
  const essayQuestions = getEssayQuestions(data);
  for (let i = 0; i < essayQuestions.length; i++) {
    const q = essayQuestions[i];
    const qNum = 41 + i;
    if (essayExpl.has(qNum)) {
      if (!q.explanation) q.explanation = essayExpl.get(qNum)!;
    }
  }

  data = deduplicateQuestions(data);
  data = sortQuestions(data);
  writeJson(jsonPath, data);

  const mc = getMcQuestions(data);
  const essay = getEssayQuestions(data);
  console.log(`  MC: ${mc.length}, Essay: ${essay.length}`);
  console.log(`  MC empty answer: ${mc.filter(q => !q.answer).length}, empty expl: ${mc.filter(q => !q.explanation).length}`);
  console.log(`  Essay empty answer: ${essay.filter(q => !q.answer).length}, empty expl: ${essay.filter(q => !q.explanation).length}`);
}

// ==================== 2023 修复 ====================

function fix2023() {
  console.log('\n=== Fixing 2023 ===');
  const year = 2023;
  const jsonPath = path.join(BASE, '2023年计算机统考真题及解析_exam.json');
  const primaryMd = path.join(BASE, '23年408_23年参考答案_merged.pdf-c4c14eea-6497-47e5-adf1-dcb9372bcf96', 'full.md');

  let data = readJson(jsonPath);
  data = ensureEssayEntries(data, year);
  data = cleanBlobFields(data);

  const md = readMd(primaryMd);
  if (!md) {
    console.log('  ⚠ No primary MD found, skipping');
    data = sortQuestions(data);
    writeJson(jsonPath, data);
    return;
  }

  // 格式: "01. D。【解析】..."
  const mcParsed = parseMcFormat1(md);
  console.log(`  MC parsed: ${mcParsed.length}`);

  // Essay: "## 41.【解析】..."
  const essayExpl = parseEssaySection(md);
  console.log(`  Essay explanations: ${essayExpl.size}`);

  // 更新 MC — force overwrite (previous run wrote misaligned explanations)
  const mcQuestions = getMcQuestions(data);
  for (let i = 0; i < mcQuestions.length; i++) {
    const q = mcQuestions[i];
    const qNum = i + 1;
    const parsed = mcParsed.find(p => p.num === qNum);
    if (parsed) {
      q.answer = parsed.answer;
      q.explanation = parsed.explanation;
    }
  }

  // 更新 essay — force overwrite
  const essayQuestions = getEssayQuestions(data);
  for (let i = 0; i < essayQuestions.length; i++) {
    const q = essayQuestions[i];
    const qNum = 41 + i;
    if (essayExpl.has(qNum)) {
      q.explanation = essayExpl.get(qNum)!;
    }
  }

  // Fix Q047 empty question text
  const q47 = data.find((q: any) => q.id.includes('-047'));
  if (q47 && !q47.question) {
    q47.question = '47. (9 分) 某网络拓扑如下图所示, 主机 H 登录到 FTP 服务器后, 向服务器上传一个大小为 $18000 \\mathrm{~B}$ 的文件 F。假设 H 为传输 F 建立数据连接时, 选择的初始序号为 100, $\\mathrm{MSS} = 1000 \\mathrm{~B}$ , 拥塞控制的初始阈值是 4MSS, RTT = 10ms, 忽略 TCP 的传输时延; 在 F 的传输过程中, H 均以 MSS 段向服务器发送数据, 且未发生差错、丢包和乱序现象。\n\n<img src="images/09d6ddca807f4505052c0af413166f4e17c42565a9112577377fee0780c9b312.jpg" />\n\n请回答下列问题。\n\n(1) FTP 的控制连接是持久的还是非持久的? FTP 的数据连接是持久的还是非持久的? H 登录 FTP 服务器时, 建立的 TCP 连接是控制连接还是数据连接?\n(2) H 通过数据连接发送 F 时，F 的第一个字节序号是多少？在断开数据连接的过程中，FTP 服务器发送的第二次挥手 ACK 段的确认序号是多少？\n(3) H 通过数据连接发送 F 的过程中, 当 H 收到确认序号为 2101 的确认时, H 的拥塞窗口调整为多少? 收到确认序号为 7101 的确认段时, H 的拥塞窗口调整为多少?\n(4) H 从请求建立数据连接开始, 到确认 F 已被服务全部接收为止, 至少需要多长时间? 在这期间应用层数据的平均发送速率是多少?';
    if (!q47.relatedImages) q47.relatedImages = [];
    const imgPath = 'images/09d6ddca807f4505052c0af413166f4e17c42565a9112577377fee0780c9b312.jpg';
    if (!q47.relatedImages.includes(imgPath)) q47.relatedImages.push(imgPath);
  }

  data = deduplicateQuestions(data);
  data = sortQuestions(data);
  writeJson(jsonPath, data);

  const mc = getMcQuestions(data);
  const essay = getEssayQuestions(data);
  console.log(`  MC: ${mc.length}, Essay: ${essay.length}`);
  console.log(`  MC empty answer: ${mc.filter(q => !q.answer).length}, empty expl: ${mc.filter(q => !q.explanation).length}`);
  console.log(`  Essay empty answer: ${essay.filter(q => !q.answer).length}, empty expl: ${essay.filter(q => !q.explanation).length}`);
}

// ==================== 2024 修复 ====================

function fix2024() {
  console.log('\n=== Fixing 2024 ===');
  const year = 2024;
  const jsonPath = path.join(BASE, '2024年计算机统考真题及解析_exam.json');
  const primaryMd = path.join(BASE, '24年408_24年参考答案_merged.pdf-acb0214d-89e4-4ca6-aba9-2a57978f0476', 'full.md');

  let data = readJson(jsonPath);
  data = ensureMcEntries(data, year);
  data = ensureEssayEntries(data, year);
  data = cleanBlobFields(data);

  const md = readMd(primaryMd);
  if (!md) {
    console.log('  ⚠ No primary MD found, skipping');
    data = sortQuestions(data);
    writeJson(jsonPath, data);
    return;
  }

  // 格式2: "N.【参考答案】X\n【解析】explanation"
  const mcParsed = parseMcFormat2(md);
  console.log(`  MC parsed: ${mcParsed.length}`);

  // Essay: "## N.【解析】..."
  const essayExpl = parseEssaySection(md);
  console.log(`  Essay explanations: ${essayExpl.size}`);

  // 更新 MC
  const mcQuestions = getMcQuestions(data);
  for (let i = 0; i < mcQuestions.length; i++) {
    const q = mcQuestions[i];
    const qNum = i + 1;
    const parsed = mcParsed.find(p => p.num === qNum);
    if (parsed) {
      if (!q.answer && parsed.answer) q.answer = parsed.answer;
      if (!q.explanation && parsed.explanation) q.explanation = parsed.explanation;
    }
  }

  // 更新 essay
  const essayQuestions = getEssayQuestions(data);
  for (let i = 0; i < essayQuestions.length; i++) {
    const q = essayQuestions[i];
    const qNum = 41 + i;
    if (essayExpl.has(qNum)) {
      if (!q.explanation) q.explanation = essayExpl.get(qNum)!;
    }
  }

  data = deduplicateQuestions(data);
  data = sortQuestions(data);
  writeJson(jsonPath, data);

  const mc = getMcQuestions(data);
  const essay = getEssayQuestions(data);
  console.log(`  MC: ${mc.length}, Essay: ${essay.length}`);
  console.log(`  MC empty answer: ${mc.filter(q => !q.answer).length}, empty expl: ${mc.filter(q => !q.explanation).length}`);
  console.log(`  Essay empty answer: ${essay.filter(q => !q.answer).length}, empty expl: ${essay.filter(q => !q.explanation).length}`);
}

// ==================== 2025 修复 ====================

function fix2025() {
  console.log('\n=== Fixing 2025 ===');
  const year = 2025;
  const jsonPath = path.join(BASE, '2025年计算机统考真题及解析_exam.json');
  const primaryMd = path.join(BASE, '25年408_merged.pdf-75db6e25-5133-4ad9-805b-b113070e8174', 'full.md');

  let data = readJson(jsonPath);
  data = ensureEssayEntries(data, year);
  data = cleanBlobFields(data);

  const md = readMd(primaryMd);
  if (!md) {
    console.log('  ⚠ No primary MD found, skipping');
    data = sortQuestions(data);
    writeJson(jsonPath, data);
    return;
  }

  // 25年格式: "【参考答案】X" 无题号前缀 (格式3)
  let mcParsed = parseMcFormat3(md);
  console.log(`  MC parsed (format3): ${mcParsed.length}`);

  // 备选: 格式2
  if (mcParsed.length < 20) {
    const f2 = parseMcFormat2(md);
    console.log(`  MC parsed (format2): ${f2.length}`);
    // 合并，format3 优先
    for (const p of f2) {
      if (!mcParsed.find(r => r.num === p.num)) {
        mcParsed.push(p);
      }
    }
    mcParsed.sort((a, b) => a.num - b.num);
  }

  // Essay — 2025格式: Q45-Q47按题号定位, 非顺序分配
  const essayExpl = parseEssaySectionFormat3(md);
  console.log(`  Essay explanations: ${essayExpl.size}`);
  for (const [num, text] of essayExpl) {
    console.log(`    Q${num}: ${text.slice(0, 60)}...`);
  }

  // 更新 MC
  const mcQuestions = getMcQuestions(data);
  for (let i = 0; i < mcQuestions.length; i++) {
    const q = mcQuestions[i];
    const qNum = i + 1;
    const parsed = mcParsed.find(p => p.num === qNum);
    if (parsed) {
      if (!q.answer && parsed.answer) q.answer = parsed.answer;
      if (!q.explanation && parsed.explanation) q.explanation = parsed.explanation;
    }
  }

  // 更新 essay — 直接覆盖旧的错误explanation
  const essayQuestions = getEssayQuestions(data);
  for (let i = 0; i < essayQuestions.length; i++) {
    const q = essayQuestions[i];
    const qNum = 41 + i;
    if (essayExpl.has(qNum)) {
      q.explanation = essayExpl.get(qNum)!;
    }
  }

  data = deduplicateQuestions(data);
  data = sortQuestions(data);
  writeJson(jsonPath, data);

  const mc = getMcQuestions(data);
  const essay = getEssayQuestions(data);
  console.log(`  MC: ${mc.length}, Essay: ${essay.length}`);
  console.log(`  MC empty answer: ${mc.filter(q => !q.answer).length}, empty expl: ${mc.filter(q => !q.explanation).length}`);
  console.log(`  Essay empty answer: ${essay.filter(q => !q.answer).length}, empty expl: ${essay.filter(q => !q.explanation).length}`);
}

// ==================== Main ====================

fix2022();
fix2023();
fix2024();
fix2025();

console.log('\n=== Done ===');
