import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const DATA_DIR = join(ROOT, 'src/data/questions');

const FILE1 = join(DATA_DIR, '2026操作系统_removed_cropped-compressed.pdf-a5e9cbd6-05f7-4d12-aa87-c238c7b8b2e8/full.md');
const FILE2 = join(DATA_DIR, '2026操作系统_removed_cropped-compressed.pdf-1daa5888-e09c-43b3-b249-bf778ca8f78a/full.md');

const OUTPUT_JSON = join(DATA_DIR, '2026王道操作系统_exam.json');
const ERROR_LOG = join(DATA_DIR, '2026_os_extraction_errors.log');

const CHAPTER_NAMES = { '1': '计算机系统概述', '2': '进程管理', '3': '内存管理', '4': '文件管理', '5': '输入/输出管理' };
const SECTION_NAMES = {
  '1.1': '操作系统的基本概念', '1.2': '操作系统发展历程', '1.3': '操作系统的运行环境', '1.6': '虚拟机',
  '2.1': '进程与线程', '2.2': 'CPU调度', '2.3': '同步与互斥', '2.4': '死锁',
  '3.1': '内存管理概念', '3.2': '虚拟内存管理',
  '4.1': '文件系统基础', '4.2': '目录', '4.3': '文件系统实现',
  '5.1': 'I/O管理概述', '5.2': '设备管理', '5.3': '磁盘和固态硬盘',
};

function cleanOcr(text) {
  if (!text) return '';
  let s = text;
  s = s.replace(/https?:\/\/\S+/g, '');
  s = s.replace(/www\.\S+/g, '');
  s = s.replace(/[\u200B\u200C\u200D\uFEFF]/g, '');
  s = s.replace(/\u00A0/g, ' ');
  s = s.replace(/[ \t]+/g, ' ');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

function getChapterFromPrefix(p) { return `第${p.split('.')[0]}章 ${CHAPTER_NAMES[p.split('.')[0]] || ''}`; }

function parseExerciseBlock(text) {
  const lines = text.split('\n');
  const questions = [];
  let currentType = 'choice';
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (/^(##\s*)?(一、单项选择题|单项选择题)$/.test(line)) { currentType = 'choice'; i++; continue; }
    if (/^(##\s*)?(二、综合应用题|综合应用题)$/.test(line)) { currentType = 'short-answer'; i++; continue; }
    const qMatch = line.match(/^(\d+)\.\s*(.*)/);
    if (qMatch) {
      const qNum = parseInt(qMatch[1]);
      let qt = qMatch[2].trim();
      i++;
      while (i < lines.length) {
        const nl = lines[i].trim();
        if (nl === '') { i++; continue; }
        if (/^[A-D]\./.test(nl)) break;
        if (/^\d+\./.test(nl)) break;
        if (/^(##\s*)?(二、|一、)/.test(nl)) break;
        qt += '\n' + nl;
        i++;
      }
      qt = cleanOcr(qt);
      let options = [];
      if (currentType === 'choice') {
        while (i < lines.length) {
          const ol = lines[i].trim();
          const om = ol.match(/^([A-D])\.\s*(.*)/);
          if (om) {
            let c = om[2].trim();
            i++;
            while (i < lines.length) {
              const cl = lines[i].trim();
              if (cl === '' || /^[A-D]\./.test(cl) || /^\d+\./.test(cl) || /^(##\s*)?(二、|一、)/.test(cl)) break;
              c += ' ' + cl;
              i++;
            }
            options.push({ label: om[1], content: cleanOcr(c) });
          } else if (ol === '') { i++; } else break;
        }
      }
      questions.push({ number: qNum, type: currentType, question: qt, options });
    } else i++;
  }
  return questions;
}

function parseAnswerBlock(text) {
  const lines = text.split('\n');
  const choiceAnswers = new Map();
  const essayAnswers = new Map();
  let currentSection = 'choice';
  let i = 0;
  let inCodeBlock = false;

  while (i < lines.length) {
    const line = lines[i].trim();

    if (line.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      i++;
      continue;
    }
    if (inCodeBlock) { i++; continue; }

    if (/^(##\s*)?(一、单项选择题|单项选择题)/.test(line)) { currentSection = 'choice'; i++; continue; }
    if (/^(##\s*)?(二、综合应用题|综合应用题)/.test(line)) { currentSection = 'essay'; i++; continue; }

    let ansMatch = line.match(/^(?:##\s*)?(\d+)\.\s*(.*)/);
    if (!ansMatch) ansMatch = line.match(/^(?:##\s*)?(\d+)\s*[.．]\s*(.*)/);

    if (ansMatch) {
      const ansNum = parseInt(ansMatch[1]);
      let firstLine = ansMatch[2].trim();
      if (firstLine.includes('【解答】')) firstLine = '';

      let answer = '';
      let explanation = '';
      i++;
      const bodyLines = [firstLine];
      let bodyInCode = false;

      while (i < lines.length) {
        const nl = lines[i].trim();
        if (nl.startsWith('```')) { bodyInCode = !bodyInCode; bodyLines.push(nl); i++; continue; }
        if (bodyInCode) { bodyLines.push(nl); i++; continue; }
        if (nl === '') { i++; continue; }
        let nm = nl.match(/^(?:##\s*)?(\d+)\.\s/);
        if (!nm) nm = nl.match(/^(?:##\s*)?(\d+)\s*[.．]\s/);
        if (!nm) nm = nl.match(/^(?:##\s*)?(\d+)\.[\s【]/);
        if (nm) break;
        if (/^(##\s*)?(二、综合应用题|一、单项选择题|综合应用题|单项选择题)/.test(nl)) break;
        if (/^# [^#]/.test(nl)) break;
        bodyLines.push(nl);
        i++;
      }

      const fullText = cleanOcr(bodyLines.filter(l => l).join('\n'));
      const slm = firstLine.match(/^([A-D](?:[,，\s]+[A-D])*)$/);
      if (slm) {
        answer = slm[1].replace(/[,，\s]+/g, ' ').trim();
        explanation = cleanOcr(bodyLines.slice(1).filter(l => l).join('\n'));
      } else {
        const ilm = firstLine.match(/^([A-D](?:[,，\s]+[A-D])*)\s+(.*)/);
        if (ilm) {
          answer = ilm[1].replace(/[,，\s]+/g, ' ').trim();
          explanation = cleanOcr([ilm[2], ...bodyLines.slice(1)].filter(l => l).join('\n'));
        } else {
          explanation = fullText;
        }
      }

      const targetMap = currentSection === 'choice' ? choiceAnswers : essayAnswers;
      targetMap.set(ansNum, { answer, explanation });
    } else i++;
  }
  return { choiceAnswers, essayAnswers };
}

function main() {
  console.log('=== 操作系统教材习题提取工具 ===\n');
  const file2 = readFileSync(FILE2, 'utf-8');
  const file1 = readFileSync(FILE1, 'utf-8');
  const fullText = file2 + '\n\n' + file1;
  const lines = fullText.split('\n');
  console.log(`合并后总行数: ${lines.length}\n`);

  const sectionMarkers = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const exM = line.match(/(\d+\.\d+)\.\d+\s*本节习题精选/);
    if (exM) sectionMarkers.push({ type: 'exercise', lineNum: i, prefix: exM[1] });
    const ansM = line.match(/(\d+\.\d+)\.\d+\s*答案与解析/);
    if (ansM) sectionMarkers.push({ type: 'answer', lineNum: i, prefix: ansM[1] });
  }
  console.log(`识别到 ${sectionMarkers.filter(s => s.type === 'exercise').length} 个习题区块, ${sectionMarkers.filter(s => s.type === 'answer').length} 个答案区块\n`);

  const pairs = [];
  const exercises = sectionMarkers.filter(s => s.type === 'exercise');
  const answerSections = sectionMarkers.filter(s => s.type === 'answer');
  for (const ex of exercises) {
    const ans = answerSections.find(a => a.prefix === ex.prefix);
    if (!ans) { console.log(`[WARN] 习题区块 ${ex.prefix} 无对应答案区块`); continue; }
    const exText = lines.slice(ex.lineNum + 1, ans.lineNum).join('\n');
    const nextAfter = sectionMarkers.find(s => s.lineNum > ans.lineNum);
    let ansEnd = nextAfter ? nextAfter.lineNum : lines.length;
    for (let j = ans.lineNum + 1; j < ansEnd; j++) {
      const l = lines[j].trim();
      if (/^#\s+[^#]/.test(l) || /^##\s+\d+\.\d+\s+/.test(l)) {
        ansEnd = j;
        break;
      }
    }
    const ansText = lines.slice(ans.lineNum + 1, ansEnd).join('\n');
    pairs.push({ prefix: ex.prefix, chapter: getChapterFromPrefix(ex.prefix), sectionName: SECTION_NAMES[ex.prefix] || ex.prefix, exerciseText: exText, answerText: ansText });
  }
  console.log(`成功配对 ${pairs.length} 组\n`);

  const allQuestions = [];
  const errors = [];
  let gid = 0;

  for (const pair of pairs) {
    const questions = parseExerciseBlock(pair.exerciseText);
    const { choiceAnswers, essayAnswers } = parseAnswerBlock(pair.answerText);
    const cc = questions.filter(q => q.type === 'choice').length;
    const ec = questions.filter(q => q.type === 'short-answer').length;
    console.log(`[${pair.prefix}] ${pair.chapter} - ${pair.sectionName}: ${questions.length}题 (选择${cc}/综合${ec}), 选择答案${choiceAnswers.size}/综合答案${essayAnswers.size}`);

    for (const q of questions) {
      gid++;
      const pid = String(gid).padStart(3, '0');
      const am = q.type === 'choice' ? choiceAnswers : essayAnswers;
      const ans = am.get(q.number);
      if (!ans) errors.push({ section: pair.prefix, qNum: q.number, type: q.type, issue: '答案缺失' });

      let qt = q.type;
      if (q.options.length >= 2) qt = 'choice';
      else if (q.type === 'choice' && q.options.length < 2) qt = 'short-answer';

      allQuestions.push({
        id: `textbook-os-${pid}`,
        type: qt,
        question: q.question,
        options: q.options.map(o => `${o.label}.${o.content}`),
        answer: ans ? ans.answer : '',
        explanation: ans ? ans.explanation : '',
        relatedImages: [],
        subject: '操作系统',
        chapter: `${pair.prefix} ${pair.sectionName}`,
        difficulty: 'medium',
        imageStatus: 'no_image',
      });
    }

    const cn = new Set(questions.filter(q => q.type === 'choice').map(q => q.number));
    const en = new Set(questions.filter(q => q.type === 'short-answer').map(q => q.number));
    for (const [n] of choiceAnswers) if (!cn.has(n)) errors.push({ section: pair.prefix, qNum: n, type: 'choice', issue: '答案无对应题目' });
    for (const [n] of essayAnswers) if (!en.has(n)) errors.push({ section: pair.prefix, qNum: n, type: 'short-answer', issue: '答案无对应题目' });
  }

  console.log('\n=== 统计信息 ===');
  console.log(`总题数: ${allQuestions.length}`);
  const tc = {};
  for (const q of allQuestions) tc[q.type] = (tc[q.type] || 0) + 1;
  console.log(`题型分布: ${JSON.stringify(tc)}`);
  console.log(`异常题数: ${errors.length}`);
  const chC = {};
  for (const q of allQuestions) { const c = q.chapter.split(' ')[0].split('.')[0]; chC[`第${c}章`] = (chC[`第${c}章`] || 0) + 1; }
  console.log(`章节分布: ${JSON.stringify(chC)}`);
  console.log(`无答案题数: ${allQuestions.filter(q => !q.answer).length}`);

  console.log('\n=== 抽样验证 (5道) ===');
  const step = Math.max(1, Math.floor(allQuestions.length / 5));
  for (let i = 0; i < 5 && i * step < allQuestions.length; i++) {
    const s = allQuestions[i * step];
    console.log(`\n--- ${s.id} [${s.type}] ${s.chapter} ---`);
    console.log(`题干: ${s.question.substring(0, 150)}${s.question.length > 150 ? '...' : ''}`);
    if (s.options.length > 0) console.log(`选项: ${s.options.join(' | ')}`);
    console.log(`答案: ${s.answer || '(空)'}`);
    console.log(`解析: ${(s.explanation || '(空)').substring(0, 120)}${s.explanation && s.explanation.length > 120 ? '...' : ''}`);
  }

  if (errors.length > 0) {
    console.log('\n=== 异常日志 (前20条) ===');
    for (const e of errors.slice(0, 20)) console.log(`[ERROR] ${e.section} 第${e.qNum}题(${e.type}): ${e.issue}`);
    if (errors.length > 20) console.log(`... 共 ${errors.length} 条异常`);
    writeFileSync(ERROR_LOG, errors.map(e => `${e.section} 第${e.qNum}题(${e.type}): ${e.issue}`).join('\n'), 'utf-8');
  }

  writeFileSync(OUTPUT_JSON, JSON.stringify(allQuestions, null, 2), 'utf-8');
  console.log(`\n题库JSON已保存到: ${OUTPUT_JSON}`);
  console.log(`文件大小: ${(Buffer.byteLength(JSON.stringify(allQuestions, null, 2)) / 1024).toFixed(1)} KB`);
}

main();
