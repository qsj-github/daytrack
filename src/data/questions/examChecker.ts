#!/usr/bin/env node
/**
 * 试卷自动筛查工具
 * 
 * 功能：
 * 1. 检测JSON数据质量问题
 * 2. 检测图片缺失
 * 3. 检测选项异常
 * 4. 检测题目类型错误
 * 5. 生成详细报告
 * 
 * 用法：
 *   npx tsx src/data/questions/examChecker.ts [exam_name]
 * 
 * 示例：
 *   npx tsx src/data/questions/examChecker.ts 2021
 *   npx tsx src/data/questions/examChecker.ts 2022
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ──────────────────── 类型定义 ────────────────────

interface Question {
  id: string;
  type: string;
  question: string;
  options?: string[] | null;
  answer?: string | null;
  explanation?: string | null;
  contentBlocks?: Array<Record<string, unknown>>;
  relatedImages?: string[];
  [key: string]: unknown;
}

interface Issue {
  severity: 'ERROR' | 'WARNING' | 'INFO';
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

interface QuestionReport {
  questionNum: number;
  questionId: string;
  issues: Issue[];
}

interface ExamReport {
  examName: string;
  totalQuestions: number;
  questionsWithIssues: number;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  questions: QuestionReport[];
  summary: Record<string, number>;
}

// ──────────────────── 检测规则 ────────────────────

const CHECKS = {
  // 选择题选项数量检查
  CHECK_OPTION_COUNT: (q: Question, num: number): Issue | null => {
    if (q.type !== 'choice' && q.type !== 'multi-choice') return null;
    const opts = q.options || [];
    if (opts.length === 0) {
      return {
        severity: 'ERROR',
        code: 'CHECK_OPTION_COUNT',
        message: `Q${num}: 选择题没有选项`,
      };
    }
    if (opts.length < 4) {
      return {
        severity: 'WARNING',
        code: 'CHECK_OPTION_COUNT',
        message: `Q${num}: 选项不足4个（${opts.length}个）`,
        details: { options: opts },
      };
    }
    if (opts.length > 4) {
      return {
        severity: 'WARNING',
        code: 'CHECK_OPTION_COUNT',
        message: `Q${num}: 选项超过4个（${opts.length}个）`,
        details: { options: opts },
      };
    }
    return null;
  },

  // 选项内容异常检查
  CHECK_OPTION_CONTENT: (q: Question, num: number): Issue | null => {
    const opts = q.options || [];
    if (opts.length === 0) return null;

    // 检查是否有重复选项
    const uniqueOpts = new Set(opts.map(o => o.trim().toLowerCase()));
    if (uniqueOpts.size < opts.length) {
      return {
        severity: 'WARNING',
        code: 'CHECK_OPTION_CONTENT',
        message: `Q${num}: 存在重复选项`,
        details: { options: opts },
      };
    }

    // 检查选项是否包含其他题号
    for (const opt of opts) {
      if (/^\d+\./.test(opt.trim())) {
        return {
          severity: 'ERROR',
          code: 'CHECK_OPTION_CONTENT',
          message: `Q${num}: 选项包含题号格式`,
          details: { option: opt },
        };
      }
    }

    return null;
  },

  // 题目类型检查
  CHECK_QUESTION_TYPE: (q: Question, num: number, expectedRange: { start: number; end: number; type: string }): Issue | null => {
    if (num >= expectedRange.start && num <= expectedRange.end) {
      if (q.type !== expectedRange.type) {
        return {
          severity: 'ERROR',
          code: 'CHECK_QUESTION_TYPE',
          message: `Q${num}: 题型错误，应为${expectedRange.type}，实际为${q.type}`,
          details: { expected: expectedRange.type, actual: q.type },
        };
      }
    }
    return null;
  },

  // 图片检查
  CHECK_IMAGE: (q: Question, num: number, imagesDir: string): Issue | null => {
    // 检查题目中是否引用图片
    const imgRefs = q.question.match(/src="([^"]+)"/g);
    if (!imgRefs) return null;

    for (const ref of imgRefs) {
      const srcMatch = ref.match(/src="([^"]+)"/);
      if (srcMatch) {
        const src = srcMatch[1];
        // 检查本地图片是否存在
        if (src.startsWith('imgs/')) {
          const imgPath = path.join(imagesDir, src.replace('imgs/', ''));
          if (!fs.existsSync(imgPath)) {
            return {
              severity: 'ERROR',
              code: 'CHECK_IMAGE',
              message: `Q${num}: 图片文件不存在 ${src}`,
              details: { src, expectedPath: imgPath },
            };
          }
        }
      }
    }
    return null;
  },

  // 答案检查
  CHECK_ANSWER: (q: Question, num: number): Issue | null => {
    if (q.type === 'choice' || q.type === 'multi-choice') {
      if (!q.answer) {
        return {
          severity: 'WARNING',
          code: 'CHECK_ANSWER',
          message: `Q${num}: 选择题没有答案`,
        };
      }
      // 检查答案格式
      if (q.type === 'choice' && !/^[A-D]$/.test(String(q.answer).trim())) {
        return {
          severity: 'WARNING',
          code: 'CHECK_ANSWER',
          message: `Q${num}: 答案格式异常 "${q.answer}"`,
          details: { answer: q.answer },
        };
      }
    }
    return null;
  },

  // 题目长度检查
  CHECK_QUESTION_LENGTH: (q: Question, num: number): Issue | null => {
    if (!q.question || q.question.trim().length < 10) {
      return {
        severity: 'WARNING',
        code: 'CHECK_QUESTION_LENGTH',
        message: `Q${num}: 题目过短（${q.question?.length || 0}字）`,
      };
    }
    return null;
  },

  // OCR错误检查
  CHECK_OCR_ERRORS: (q: Question, num: number): Issue[] => {
    const issues: Issue[] = [];
    const text = q.question || '';

    // 常见OCR错误模式
    const ocrPatterns = [
      { pattern: /int sum=0:/, fix: 'int sum=0;', desc: '冒号应为分号' },
      { pattern: /i\*-2/, fix: 'i*=2', desc: '乘法符号错误' },
      { pattern: /in\*\s*i-0/, fix: 'int j=0', desc: '变量声明错误' },
      { pattern: /存在位皮皮灰/, fix: '存在位', desc: 'OCR残留字符' },
      { pattern: /三又树/, fix: '三叉树', desc: 'OCR识别错误' },
      { pattern: /所有素的/, fix: '所有元素的', desc: 'OCR识别错误' },
      { pattern: /对应 ir 的/, fix: '对应 in 的', desc: 'OCR识别错误' },
    ];

    for (const { pattern, fix, desc } of ocrPatterns) {
      if (pattern.test(text)) {
        issues.push({
          severity: 'WARNING',
          code: 'CHECK_OCR_ERRORS',
          message: `Q${num}: OCR错误 - ${desc}，应为 "${fix}"`,
          details: { pattern: pattern.source, fix },
        });
      }
    }

    return issues;
  },

  // 题目重复检查
  CHECK_DUPLICATE: (questions: Question[], num: number): Issue | null => {
    const q = questions[num - 1];
    if (!q) return null;

    // 检查题目内容是否重复
    const text = q.question || '';
    const halfLen = Math.floor(text.length / 2);
    if (halfLen > 20) {
      const firstHalf = text.substring(0, halfLen);
      const secondHalf = text.substring(halfLen);
      if (firstHalf === secondHalf || text.includes(firstHalf.substring(0, 50), 50)) {
        return {
          severity: 'ERROR',
          code: 'CHECK_DUPLICATE',
          message: `Q${num}: 题目内容重复`,
        };
      }
    }
    return null;
  },

  // KaTeX公式检查
  CHECK_KATEX: (q: Question, num: number): Issue[] => {
    const issues: Issue[] = [];
    const text = q.question || '';

    // 检查KaTeX公式空格
    const katexMatches = text.match(/\$[^$]+\$/g);
    if (katexMatches) {
      for (const formula of katexMatches) {
        if (/\$\s+/.test(formula) || /\s+\$/.test(formula)) {
          issues.push({
            severity: 'INFO',
            code: 'CHECK_KATEX',
            message: `Q${num}: KaTeX公式有多余空格 "${formula}"`,
          });
        }
      }
    }

    return issues;
  },
};

// ──────────────────── 主程序 ────────────────────

function checkExam(examPath: string, imagesDir: string): ExamReport {
  const data = JSON.parse(fs.readFileSync(examPath, 'utf-8')) as Question[];
  const examName = path.basename(examPath, '_exam.json');

  const report: ExamReport = {
    examName,
    totalQuestions: data.length,
    questionsWithIssues: 0,
    errorCount: 0,
    warningCount: 0,
    infoCount: 0,
    questions: [],
    summary: {},
  };

  // 408考试的题型分布
  const typeRanges = [
    { start: 1, end: 40, type: 'choice' },
    { start: 41, end: 47, type: 'short-answer' },
  ];

  for (let i = 0; i < data.length; i++) {
    const q = data[i];
    const num = i + 1;
    const issues: Issue[] = [];

    // 运行所有检查
    const optionCountIssue = CHECKS.CHECK_OPTION_COUNT(q, num);
    if (optionCountIssue) issues.push(optionCountIssue);

    const optionContentIssue = CHECKS.CHECK_OPTION_CONTENT(q, num);
    if (optionContentIssue) issues.push(optionContentIssue);

    for (const range of typeRanges) {
      const typeIssue = CHECKS.CHECK_QUESTION_TYPE(q, num, range);
      if (typeIssue) issues.push(typeIssue);
    }

    const imageIssue = CHECKS.CHECK_IMAGE(q, num, imagesDir);
    if (imageIssue) issues.push(imageIssue);

    const answerIssue = CHECKS.CHECK_ANSWER(q, num);
    if (answerIssue) issues.push(answerIssue);

    const lengthIssue = CHECKS.CHECK_QUESTION_LENGTH(q, num);
    if (lengthIssue) issues.push(lengthIssue);

    const ocrIssues = CHECKS.CHECK_OCR_ERRORS(q, num);
    issues.push(...ocrIssues);

    const duplicateIssue = CHECKS.CHECK_DUPLICATE(data, num);
    if (duplicateIssue) issues.push(duplicateIssue);

    const katexIssues = CHECKS.CHECK_KATEX(q, num);
    issues.push(...katexIssues);

    // 统计
    if (issues.length > 0) {
      report.questionsWithIssues++;
      for (const issue of issues) {
        if (issue.severity === 'ERROR') report.errorCount++;
        else if (issue.severity === 'WARNING') report.warningCount++;
        else report.infoCount++;

        report.summary[issue.code] = (report.summary[issue.code] || 0) + 1;
      }
    }

    report.questions.push({
      questionNum: num,
      questionId: q.id,
      issues,
    });
  }

  return report;
}

function generateReport(report: ExamReport): string {
  const lines: string[] = [];

  lines.push('═══════════════════════════════════════════════════════════');
  lines.push(`  试卷质量检查报告: ${report.examName}`);
  lines.push(`  生成时间: ${new Date().toISOString()}`);
  lines.push('═══════════════════════════════════════════════════════════');
  lines.push('');
  lines.push(`总题数: ${report.totalQuestions}`);
  lines.push(`有问题题目: ${report.questionsWithIssues}`);
  lines.push(`错误: ${report.errorCount} | 警告: ${report.warningCount} | 信息: ${report.infoCount}`);
  lines.push('');

  // 按类型统计
  lines.push('--- 问题类型统计 ---');
  for (const [code, count] of Object.entries(report.summary).sort((a, b) => b[1] - a[1])) {
    lines.push(`  ${code}: ${count}`);
  }
  lines.push('');

  // 详细问题
  lines.push('--- 详细问题 ---');
  for (const q of report.questions) {
    if (q.issues.length > 0) {
      lines.push(`\nQ${q.questionNum} (${q.questionId}):`);
      for (const issue of q.issues) {
        const icon = issue.severity === 'ERROR' ? '❌' : issue.severity === 'WARNING' ? '⚠️' : 'ℹ️';
        lines.push(`  ${icon} [${issue.code}] ${issue.message}`);
      }
    }
  }

  return lines.join('\n');
}

// ──────────────────── CLI ────────────────────

const examArg = process.argv[2] || '2022';
const questionsDir = path.join(__dirname);
const examFile = path.join(questionsDir, `${examArg}年计算机统考真题及解析_exam.json`);
const imagesDir = path.join('public', 'data', 'exams', `exam-408-${examArg}`, 'imgs');

if (!fs.existsSync(examFile)) {
  console.error(`文件不存在: ${examFile}`);
  process.exit(1);
}

const report = checkExam(examFile, imagesDir);
const reportText = generateReport(report);
console.log(reportText);

// 保存报告
const reportPath = path.join(questionsDir, `exam-check-report-${examArg}.json`);
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');
console.log(`\n报告已保存: ${reportPath}`);
