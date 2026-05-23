import fs from 'fs';
import path from 'path';

/**
 * Markdown 题目解析脚本（纯 JS，无需额外依赖）
 *
 * 用法: node md_to_question.mjs <input.md> <output.json>
 *
 * 支持的 Markdown 格式：
 *   ### 题目：<ID>
 *   类型：choice|multi-choice|fill-blank|...
 *   难度：easy|medium|hard
 *   答案：<答案>
 *   科目：<subject_id>
 *   章节：<chapter_name>
 *   图片目录：<dir>
 *   ![alt](src)        — 图片
 *   |---|---|           — 表格
 *   ```lang ... ```     — 代码块
 *   $$...$$             — 数学公式
 *   A. B. C. D.         — 选项
 *   ---解析---           — 解析分隔
 */

function parseMarkdownFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');

  const questions = [];
  let currentQuestion = null;
  let currentBlocks = [];
  let currentOptions = [];
  let isParsingExplanation = false;
  let textBuffer = [];

  const flushTextBuffer = () => {
    if (textBuffer.length > 0) {
      const text = textBuffer.join('\n').trim();
      if (text) {
        if (isParsingExplanation) {
          currentQuestion.explanation = (currentQuestion.explanation || '') + text + '\n';
        } else {
          currentBlocks.push({ type: 'text', text });
        }
      }
      textBuffer = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('### 题目：')) {
      flushTextBuffer();
      if (currentQuestion) {
        currentQuestion.contentBlocks = currentBlocks;
        currentQuestion.options = currentOptions.length > 0 ? currentOptions : undefined;
        questions.push(currentQuestion);
      }
      currentQuestion = {
        id: line.replace('### 题目：', '').trim(),
        type: 'choice',
        difficulty: 'medium',
        answer: '',
        subject: 'default',
        question: '(见详细内容)',
        explanation: ''
      };
      currentBlocks = [];
      currentOptions = [];
      isParsingExplanation = false;
      i++;
      continue;
    }

    if (!currentQuestion) { i++; continue; }

    if (line.startsWith('类型：')) { currentQuestion.type = line.replace('类型：', '').trim(); i++; continue; }
    if (line.startsWith('难度：')) { currentQuestion.difficulty = line.replace('难度：', '').trim(); i++; continue; }
    if (line.startsWith('答案：')) { currentQuestion.answer = line.replace('答案：', '').trim(); i++; continue; }
    if (line.startsWith('科目：')) { currentQuestion.subject = line.replace('科目：', '').trim(); i++; continue; }
    if (line.startsWith('章节：')) { currentQuestion.chapter = line.replace('章节：', '').trim(); i++; continue; }
    if (line.startsWith('图片目录：')) { currentQuestion.imageDir = line.replace('图片目录：', '').trim(); i++; continue; }

    if (line.trim() === '---解析---') {
      flushTextBuffer();
      isParsingExplanation = true;
      i++;
      continue;
    }

    if (/^[A-Z][.、]\s/.test(line.trim())) {
      flushTextBuffer();
      currentOptions.push(line.trim());
      i++;
      continue;
    }

    const imgMatch = line.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      flushTextBuffer();
      currentBlocks.push({ type: 'image', alt: imgMatch[1], src: imgMatch[2] });
      i++;
      continue;
    }

    if (line.trim().startsWith('```')) {
      flushTextBuffer();
      const language = line.trim().replace('```', '');
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      currentBlocks.push({ type: 'code', language: language || 'text', code: codeLines.join('\n') });
      i++;
      continue;
    }

    if (line.trim() === '$$') {
      flushTextBuffer();
      const mathLines = [];
      i++;
      while (i < lines.length && lines[i].trim() !== '$$') {
        mathLines.push(lines[i]);
        i++;
      }
      currentBlocks.push({ type: 'math', latex: mathLines.join('\n') });
      i++;
      continue;
    }

    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      flushTextBuffer();
      const headers = line.split('|').filter(Boolean).map(s => s.trim());
      i++;
      if (i < lines.length && lines[i].includes('---')) i++;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(lines[i].split('|').filter(Boolean).map(s => s.trim()));
        i++;
      }
      currentBlocks.push({ type: 'table', headers, rows });
      continue;
    }

    textBuffer.push(line);
    i++;
  }

  flushTextBuffer();
  if (currentQuestion) {
    currentQuestion.contentBlocks = currentBlocks;
    currentQuestion.options = currentOptions.length > 0 ? currentOptions : undefined;
    if (currentQuestion.explanation) {
      currentQuestion.explanation = currentQuestion.explanation.trim();
    }
    questions.push(currentQuestion);
  }

  return questions;
}

const args = process.argv.slice(2);
if (args.length < 2) {
  console.log('用法: node md_to_question.mjs <input.md> <output.json>');
  process.exit(1);
}

const [inputArg, outputArg] = args;
const resolvedInput = path.resolve(inputArg);
const resolvedOutput = path.resolve(outputArg);

console.log(`读取: ${resolvedInput}`);
const q = parseMarkdownFile(resolvedInput);
fs.writeFileSync(resolvedOutput, JSON.stringify(q, null, 2), 'utf-8');
console.log(`转换 ${q.length} 道题目 → ${resolvedOutput}`);
