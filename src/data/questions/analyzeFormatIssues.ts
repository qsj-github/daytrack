/**
 * MinerU 试卷格式问题分析器
 *
 * 对比 MinerU 提取数据与前端导入数据，找出所有格式差异。
 * 生成详细报告用于人工审核。
 *
 * 运行方式: npx tsx src/data/questions/analyzeFormatIssues.ts [year]
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QUESTIONS_DIR = __dirname;

interface FormatIssue {
  type: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
  description: string;
  details?: Record<string, unknown>;
}

interface QuestionAnalysis {
  questionIndex: number;
  questionNumber: number;
  examId: string;
  mineruId: string;
  issues: FormatIssue[];
  examQuestion: string;
  mineruQuestion: string;
  examOptions: string[];
  mineruOptions: string[];
  examAnswer: string | null;
  mineruAnswer: string | null;
  examType: string;
  mineruType: string;
  hasContentBlocks: boolean;
}

interface AnalysisReport {
  generatedAt: string;
  year: string;
  totalQuestions: number;
  questionsWithIssues: number;
  criticalIssues: number;
  highIssues: number;
  mediumIssues: number;
  lowIssues: number;
  infoIssues: number;
  categorySummary: Record<string, number>;
  questions: QuestionAnalysis[];
}

// ──────────────────── 辅助函数 ────────────────────

function loadJson(relativePath: string): Record<string, unknown>[] {
  const filePath = path.resolve(QUESTIONS_DIR, relativePath);
  if (!fs.existsSync(filePath)) {
    console.error(`文件不存在: ${filePath}`);
    return [];
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function findFile(pattern: string): string | null {
  const files = fs.readdirSync(QUESTIONS_DIR);
  for (const file of files) {
    if (file.includes(pattern) && file.endsWith('.json') && !file.includes('_fixed')) {
      return file;
    }
  }
  return null;
}

// ──────────────────── 分析函数 ────────────────────

function analyzeQuestion(
  exam: Record<string, unknown>,
  mineru: Record<string, unknown>,
  index: number,
): QuestionAnalysis {
  const issues: FormatIssue[] = [];
  
  const examQ = String(exam.question || '').trim();
  const mineruQ = String(mineru.question || '').trim();
  const examOpts = (exam.options as string[]) || [];
  const mineruOpts = (mineru.options as string[]) || [];
  const examAnswer = exam.answer as string | null;
  const mineruAnswer = mineru.answer as string | null;
  const examType = String(exam.type || 'choice');
  const mineruType = String(mineru.type || 'choice');
  const hasContentBlocks = Array.isArray(mineru.contentBlocks) && 
    (mineru.contentBlocks as unknown[]).length > 0;

  // 1. ID前缀差异
  issues.push({
    type: 'ID_PREFIX',
    severity: 'INFO',
    description: 'ID前缀不同',
    details: { exam: exam.id, mineru: mineru.id },
  });

  // 2. 题干截断 (MinerU比前端短很多)
  if (examQ.length > mineruQ.length * 2 && mineruQ.length < 200) {
    issues.push({
      type: 'QUESTION_TRUNCATED',
      severity: 'CRITICAL',
      description: 'MinerU题干被严重截断',
      details: {
        examLength: examQ.length,
        mineruLength: mineruQ.length,
        examPreview: examQ.substring(0, 100),
        mineruPreview: mineruQ.substring(0, 100),
      },
    });
  }

  // 3. 题干长度差异 (前端更详细)
  if (examQ.length > mineruQ.length * 1.5 && mineruQ.length >= 200) {
    issues.push({
      type: 'QUESTION_MORE_DETAILED',
      severity: 'HIGH',
      description: '前端题干比MinerU更详细',
      details: {
        examLength: examQ.length,
        mineruLength: mineruQ.length,
        difference: examQ.length - mineruQ.length,
      },
    });
  }

  // 4. MinerU题干更详细
  if (mineruQ.length > examQ.length * 1.5 && examQ.length >= 100) {
    issues.push({
      type: 'MINERU_MORE_DETAILED',
      severity: 'MEDIUM',
      description: 'MinerU题干比前端更详细',
      details: {
        examLength: examQ.length,
        mineruLength: mineruQ.length,
        difference: mineruQ.length - examQ.length,
      },
    });
  }

  // 5. 选项数量差异
  if (examOpts.length !== mineruOpts.length) {
    issues.push({
      type: 'OPTION_COUNT',
      severity: 'HIGH',
      description: '选项数量不同',
      details: {
        examCount: examOpts.length,
        mineruCount: mineruOpts.length,
        examOptions: examOpts,
        mineruOptions: mineruOpts,
      },
    });
  }

  // 6. 选项内容差异 (选项数量相同时)
  if (examOpts.length === mineruOpts.length && examOpts.length > 0) {
    let optsDifferent = false;
    for (let j = 0; j < examOpts.length; j++) {
      if (examOpts[j] !== mineruOpts[j]) {
        optsDifferent = true;
        break;
      }
    }
    if (optsDifferent) {
      issues.push({
        type: 'OPTION_CONTENT',
        severity: 'MEDIUM',
        description: '选项内容不同',
        details: {
          examOptions: examOpts,
          mineruOptions: mineruOpts,
        },
      });
    }
  }

  // 7. 答案差异
  if (examAnswer !== mineruAnswer) {
    if (examAnswer && !mineruAnswer) {
      issues.push({
        type: 'ANSWER_MISSING',
        severity: 'HIGH',
        description: 'MinerU缺失答案',
        details: { examAnswer: examAnswer.substring(0, 100) },
      });
    } else if (!examAnswer && mineruAnswer) {
      issues.push({
        type: 'ANSWER_EXTRA',
        severity: 'MEDIUM',
        description: 'MinerU有额外答案',
        details: { mineruAnswer: mineruAnswer },
      });
    } else {
      issues.push({
        type: 'ANSWER_DIFFERENT',
        severity: 'HIGH',
        description: '答案内容不同',
        details: {
          examAnswer: examAnswer?.substring(0, 100),
          mineruAnswer: mineruAnswer?.substring(0, 100),
        },
      });
    }
  }

  // 8. 题型差异
  if (examType !== mineruType) {
    issues.push({
      type: 'TYPE_DIFFERENT',
      severity: 'MEDIUM',
      description: '题型不同',
      details: { examType, mineruType },
    });
  }

  // 9. contentBlocks
  if (hasContentBlocks) {
    const blocks = mineru.contentBlocks as Array<Record<string, unknown>>;
    const codeBlocks = blocks.filter(b => b.type === 'code');
    const tableBlocks = blocks.filter(b => b.type === 'table');
    const mathBlocks = blocks.filter(b => b.type === 'math');
    const imageBlocks = blocks.filter(b => b.type === 'image');

    if (codeBlocks.length > 0) {
      issues.push({
        type: 'HAS_CODE_BLOCKS',
        severity: 'INFO',
        description: 'MinerU有代码块',
        details: { count: codeBlocks.length },
      });
    }
    if (tableBlocks.length > 0) {
      issues.push({
        type: 'HAS_TABLE_BLOCKS',
        severity: 'INFO',
        description: 'MinerU有表格块',
        details: { count: tableBlocks.length },
      });
    }
    if (mathBlocks.length > 0) {
      issues.push({
        type: 'HAS_MATH_BLOCKS',
        severity: 'INFO',
        description: 'MinerU有数学公式',
        details: { count: mathBlocks.length },
      });
    }
    if (imageBlocks.length > 0) {
      issues.push({
        type: 'HAS_IMAGE_BLOCKS',
        severity: 'INFO',
        description: 'MinerU有图片块',
        details: { count: imageBlocks.length },
      });
    }
  }

  return {
    questionIndex: index,
    questionNumber: index + 1,
    examId: String(exam.id),
    mineruId: String(mineru.id),
    issues,
    examQuestion: examQ,
    mineruQuestion: mineruQ,
    examOptions: examOpts,
    mineruOptions: mineruOpts,
    examAnswer,
    mineruAnswer,
    examType,
    mineruType,
    hasContentBlocks,
  };
}

// ──────────────────── 主流程 ────────────────────

function analyze(year: string): AnalysisReport {
  console.log(`\n═══════════════════════════════════════════════════════════`);
  console.log(`  MinerU 试卷格式问题分析报告`);
  console.log(`  年份: ${year}`);
  console.log(`  生成时间: ${new Date().toISOString()}`);
  console.log(`═══════════════════════════════════════════════════════════\n`);

  // 查找文件
  const examFile = findFile(`${year}年计算机统考真题及解析_exam.json`);
  const mineruFile = findFile(`${year}年计算机统考真题及解析_mineru_exam.json`);

  if (!examFile || !mineruFile) {
    console.error(`找不到 ${year} 年的数据文件`);
    process.exit(1);
  }

  console.log(`前端导入文件: ${examFile}`);
  console.log(`MinerU处理文件: ${mineruFile}\n`);

  const examData = loadJson(examFile);
  const mineruData = loadJson(mineruFile);

  // 逐题分析
  const questions: QuestionAnalysis[] = [];
  const categorySummary: Record<string, number> = {};

  for (let i = 0; i < Math.min(examData.length, mineruData.length); i++) {
    const analysis = analyzeQuestion(examData[i], mineruData[i], i);
    questions.push(analysis);

    // 统计分类
    for (const issue of analysis.issues) {
      categorySummary[issue.type] = (categorySummary[issue.type] || 0) + 1;
    }
  }

  // 统计
  const questionsWithIssues = questions.filter(q => 
    q.issues.some(i => i.severity !== 'INFO')
  ).length;

  const criticalIssues = questions.reduce((sum, q) => 
    sum + q.issues.filter(i => i.severity === 'CRITICAL').length, 0
  );
  const highIssues = questions.reduce((sum, q) => 
    sum + q.issues.filter(i => i.severity === 'HIGH').length, 0
  );
  const mediumIssues = questions.reduce((sum, q) => 
    sum + q.issues.filter(i => i.severity === 'MEDIUM').length, 0
  );
  const lowIssues = questions.reduce((sum, q) => 
    sum + q.issues.filter(i => i.severity === 'LOW').length, 0
  );
  const infoIssues = questions.reduce((sum, q) => 
    sum + q.issues.filter(i => i.severity === 'INFO').length, 0
  );

  // 输出报告
  console.log('=== 汇总统计 ===');
  console.log(`总题数: ${examData.length}`);
  console.log(`有问题的题目: ${questionsWithIssues} 题`);
  console.log('');
  console.log('--- 按严重度统计 ---');
  console.log(`CRITICAL: ${criticalIssues} 个`);
  console.log(`HIGH: ${highIssues} 个`);
  console.log(`MEDIUM: ${mediumIssues} 个`);
  console.log(`LOW: ${lowIssues} 个`);
  console.log(`INFO: ${infoIssues} 个`);
  console.log('');
  console.log('--- 按类型统计 ---');
  for (const [type, count] of Object.entries(categorySummary).sort((a, b) => b[1] - a[1])) {
    console.log(`${type}: ${count} 个`);
  }

  // 输出需要关注的问题
  console.log('\n=== 需要关注的问题 ===');
  for (const q of questions) {
    const importantIssues = q.issues.filter(i => 
      i.severity === 'CRITICAL' || i.severity === 'HIGH'
    );
    if (importantIssues.length > 0) {
      console.log(`\nQ${q.questionNumber} (${q.examId}):`);
      for (const issue of importantIssues) {
        console.log(`  [${issue.severity}] ${issue.description}`);
        if (issue.details) {
          for (const [key, value] of Object.entries(issue.details)) {
            if (typeof value === 'string' && value.length > 100) {
              console.log(`    ${key}: ${value.substring(0, 100)}...`);
            } else {
              console.log(`    ${key}: ${JSON.stringify(value)}`);
            }
          }
        }
      }
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    year,
    totalQuestions: examData.length,
    questionsWithIssues,
    criticalIssues,
    highIssues,
    mediumIssues,
    lowIssues,
    infoIssues,
    categorySummary,
    questions,
  };
}

// ──────────────────── CLI ────────────────────

const year = process.argv[2] || '2022';
const report = analyze(year);

// 保存报告
const reportPath = path.join(QUESTIONS_DIR, `format-analysis-${year}.json`);
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');
console.log(`\n详细报告已保存: ${reportPath}`);
