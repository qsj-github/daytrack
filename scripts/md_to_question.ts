import fs from 'fs';
import path from 'path';

/**
 * 这是一个简单的 Markdown 题目解析脚本
 * 
 * 题目录入格式要求：
 * 
 * ### 题目：<ID>
 * 类型：choice | multi-choice | fill-blank | short-answer 等
 * 难度：easy | medium | hard
 * 答案：<正确答案>
 * 科目：<subject_id>
 * 章节：<chapter_name>
 *
 * <题目正文>
 * ![图片描述](图片路径)
 * 
 * | 表头 | 表头 |
 * | --- | --- |
 * | 内容 | 内容 |
 * 
 * ```c
 * 代码块
 * ```
 * 
 * $$
 * 数学公式
 * $$
 *
 * A. 选项1
 * B. 选项2
 * C. 选项3
 * D. 选项4
 * 
 * ---解析---
 * <解析正文>
 */

function parseMarkdownFile(filePath: string) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');

  const questions: any[] = [];
  let currentQuestion: any = null;
  let currentBlocks: any[] = [];
  let currentOptions: string[] = [];
  let isParsingExplanation = false;
  let textBuffer: string[] = [];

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

    // 新题目开始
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
        question: '（见详细内容）', // 兼容旧版必填字段
        explanation: ''
      };
      currentBlocks = [];
      currentOptions = [];
      isParsingExplanation = false;
      i++;
      continue;
    }

    if (!currentQuestion) {
      i++;
      continue;
    }

    // 解析元数据
    if (line.startsWith('类型：')) { currentQuestion.type = line.replace('类型：', '').trim(); i++; continue; }
    if (line.startsWith('难度：')) { currentQuestion.difficulty = line.replace('难度：', '').trim(); i++; continue; }
    if (line.startsWith('答案：')) { currentQuestion.answer = line.replace('答案：', '').trim(); i++; continue; }
    if (line.startsWith('科目：')) { currentQuestion.subject = line.replace('科目：', '').trim(); i++; continue; }
    if (line.startsWith('章节：')) { currentQuestion.chapter = line.replace('章节：', '').trim(); i++; continue; }
    if (line.startsWith('图片目录：')) { currentQuestion.imageDir = line.replace('图片目录：', '').trim(); i++; continue; }

    // 解析分隔符
    if (line.trim() === '---解析---') {
      flushTextBuffer();
      isParsingExplanation = true;
      i++;
      continue;
    }

    // 解析选项 (A. B. C. D.)
    if (/^[A-Z][.、]\s/.test(line.trim())) {
      flushTextBuffer();
      currentOptions.push(line.trim());
      i++;
      continue;
    }

    // 解析图片 ![alt](src)
    const imgMatch = line.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      flushTextBuffer();
      currentBlocks.push({ type: 'image', alt: imgMatch[1], src: imgMatch[2] });
      i++;
      continue;
    }

    // 解析代码块 ```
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

    // 解析数学公式块 $$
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

    // 解析表格 (简单判断)
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      flushTextBuffer();
      const headers = line.split('|').filter(Boolean).map(s => s.trim());
      i++;
      // 跳过分隔行 |---|---|
      if (i < lines.length && lines[i].includes('---')) {
        i++;
      }
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(lines[i].split('|').filter(Boolean).map(s => s.trim()));
        i++;
      }
      currentBlocks.push({ type: 'table', headers, rows });
      continue;
    }

    // 普通文本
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

const inputPath = process.argv[2];
const outputPath = process.argv[3];

if (!inputPath || !outputPath) {
  console.log('用法: npx tsx md_to_question.ts <input.md> <output.json>');
  process.exit(1);
}

const resolvedInput = path.resolve(inputPath);
const resolvedOutput = path.resolve(outputPath);

console.log(`正在读取: ${resolvedInput}`);
const q = parseMarkdownFile(resolvedInput);
fs.writeFileSync(resolvedOutput, JSON.stringify(q, null, 2), 'utf-8');
console.log(`成功转换 ${q.length} 道题目 -> ${resolvedOutput}`);
