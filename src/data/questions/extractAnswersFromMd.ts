#!/usr/bin/env npx tsx
/**
 * 从MinerU的full.md文件中提取答案，补充到exam JSON中
 * 
 * 用法: npx tsx src/data/questions/extractAnswersFromMd.ts [year]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface ExamQuestion {
  id: string;
  type: string;
  question: string;
  options: string[] | null;
  answer: string;
  explanation: string;
  [key: string]: unknown;
}

// MD文件路径映射
const MD_FILES: Record<number, string[]> = {
  2022: [
    '2022年计算机统考真题及解析.pdf-613a4333-dc88-47a0-93c4-3aa93d8beac4/full.md',
    '22年解析.pdf-b1b49528-66b9-4d48-8502-0a788c1c0e01/full.md',
  ],
  2023: ['23年408_23年参考答案_merged.pdf-c4c14eea-6497-47e5-adf1-dcb9372bcf96/full.md'],
  2024: ['24年408_24年参考答案_merged.pdf-acb0214d-89e4-4ca6-aba9-2a57978f0476/full.md'],
  2025: ['25年408_merged.pdf-75db6e25-5133-4ad9-805b-b113070e8174/full.md'],
};

function extractAnswersFromMd(mdContent: string): Map<number, string> {
  const answers = new Map<number, string>();
  const lines = mdContent.split('\n');

  // 方法1: 从表格中提取 "01. D" 格式
  for (const line of lines) {
    const tableMatches = line.matchAll(/(\d+)\s*[.．]\s*([A-D])\s*<\/td>/g);
    for (const m of tableMatches) {
      const num = parseInt(m[1]!);
      if (num >= 1 && num <= 50) {
        answers.set(num, m[2]!);
      }
    }
  }

  // 方法2: 从 "XX. Letter。【解析】..." 行提取
  for (const line of lines) {
    const m = line.trim().match(/^(\d+)\s*[.．]\s*([A-D])\s*[。．]\s*【解析】/);
    if (m) {
      const num = parseInt(m[1]!);
      if (!answers.has(num)) {
        answers.set(num, m[2]!);
      }
    }
  }

  // 方法3: 从【参考答案】块中提取
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    const refAnsMatch = line.match(/^【参考答案】\s*([A-D])\s*$/);
    if (refAnsMatch) {
      for (let j = i - 1; j >= Math.max(0, i - 10); j--) {
        const prevLine = lines[j]!.trim();
        const numMatch = prevLine.match(/^(\d+)\s*[.．、（]/);
        if (numMatch) {
          const num = parseInt(numMatch[1]!);
          if (!answers.has(num)) {
            answers.set(num, refAnsMatch[1]!);
          }
          break;
        }
      }
    }
  }

  // 方法4: 从解析文本中提取 "答案是A" "答案为B" 等
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    const ansMatch = line.match(/答案[是为：:]\s*(?:选项)?\s*([A-D])/);
    if (ansMatch) {
      for (let j = i - 1; j >= Math.max(0, i - 20); j--) {
        const prevLine = lines[j]!.trim();
        const numMatch = prevLine.match(/^(\d+)\s*[.．、（]/);
        if (numMatch) {
          const num = parseInt(numMatch[1]!);
          if (!answers.has(num)) {
            answers.set(num, ansMatch[1]!);
          }
          break;
        }
      }
    }
  }

  return answers;
}

function processYear(year: number): number {
  const mdFiles = MD_FILES[year];
  if (!mdFiles) {
    console.error(`[错误] 未找到 ${year} 年的MD文件配置`);
    return 0;
  }

  const allAnswers = new Map<number, string>();

  for (const mdFile of mdFiles) {
    const mdPath = path.join(__dirname, mdFile);
    if (!fs.existsSync(mdPath)) {
      console.warn(`[警告] MD文件不存在: ${mdFile}`);
      continue;
    }

    console.log(`[${year}] 读取: ${mdFile}`);
    const mdContent = fs.readFileSync(mdPath, 'utf-8');
    const answers = extractAnswersFromMd(mdContent);
    console.log(`[${year}]   → 找到 ${answers.size} 个答案`);

    // 合并答案（不覆盖已有的）
    for (const [num, ans] of answers) {
      if (!allAnswers.has(num)) {
        allAnswers.set(num, ans);
      }
    }
  }

  console.log(`[${year}] 合并后共 ${allAnswers.size} 个答案`);

  // 更新exam JSON
  const jsonPath = path.join(__dirname, `${year}年计算机统考真题及解析_exam.json`);
  if (!fs.existsSync(jsonPath)) {
    console.error(`[错误] JSON文件不存在: ${jsonPath}`);
    return 0;
  }

  const questions: ExamQuestion[] = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  let updated = 0;

  for (const q of questions) {
    if (q.type === 'choice' && !q.answer) {
      const numMatch = q.id.match(/-(\d+)$/);
      if (numMatch) {
        const num = parseInt(numMatch[1]!);
        const ans = allAnswers.get(num);
        if (ans !== undefined) {
          q.answer = ans;
          updated++;
        }
      }
    }
  }

  fs.writeFileSync(jsonPath, JSON.stringify(questions, null, 2), 'utf-8');
  console.log(`[${year}] 更新了 ${updated} 道题的答案`);
  return updated;
}

// CLI
const yearArg = process.argv[2];

if (yearArg !== undefined) {
  const targetYear = Number.parseInt(yearArg, 10);
  if (!Number.isInteger(targetYear) || !MD_FILES[targetYear]) {
    console.error(`[错误] 无效年份参数: ${yearArg}（可选: ${Object.keys(MD_FILES).join(', ')}）`);
    process.exit(1);
  }
  processYear(targetYear);
} else {
  const years = Object.keys(MD_FILES).map(Number).sort();
  console.log(`将处理以下年份: ${years.join(', ')}`);
  for (const year of years) {
    processYear(year);
  }
}
