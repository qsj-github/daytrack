/**
 * 全面审查2009-2020年真题 - 仅报告，不做修改
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QUESTIONS_DIR = __dirname;

interface Issue {
  year: number;
  questionId: string;
  questionNum: number;
  category: string;
  severity: 'error' | 'warning' | 'info';
  detail: string;
}

function auditYear(year: number): Issue[] {
  const examFile = path.join(QUESTIONS_DIR, `${year}年计算机统考真题及解析_exam.json`);
  if (!fs.existsSync(examFile)) return [];
  
  const data = JSON.parse(fs.readFileSync(examFile, 'utf-8')) as Record<string, unknown>[];
  const issues: Issue[] = [];
  
  // 获取图片目录中的实际文件
  const imgsDir = path.join(QUESTIONS_DIR, '..', '..', '..', 'public', 'data', 'exams', `exam-408-${year}`, 'imgs');
  const existingImages = new Set<string>();
  if (fs.existsSync(imgsDir)) {
    fs.readdirSync(imgsDir).filter(f => f.endsWith('.jpg')).forEach(f => {
      existingImages.add(`/data/exams/exam-408-${year}/imgs/${f}`);
    });
  }
  
  // 统计图片引用
  const imageRefCount = new Map<string, string[]>();
  
  for (const q of data) {
    const id = String(q.id || '');
    const questionNum = parseInt(id.match(/-(\d{3})$/)?.[1] || '0');
    const question = String(q.question || '');
    const explanation = String(q.explanation || '');
    const answer = String(q.answer || '');
    const relatedImages = (q.relatedImages as string[]) || [];
    const type = String(q.type || '');
    
    // 1. 选择题选项检查
    if (type === 'choice') {
      const options = (q.options as string[]) || [];
      if (options.length < 4) {
        issues.push({ year, questionId: id, questionNum, category: 'P01', severity: 'warning', detail: `选项只有${options.length}个` });
      }
      if (!q.answer) {
        issues.push({ year, questionId: id, questionNum, category: 'P02', severity: 'error', detail: '选择题无答案' });
      }
    }
    
    // 2. 简答题answer=explanation
    if ((type === 'essay' || type === 'short-answer') && answer && explanation && answer === explanation) {
      issues.push({ year, questionId: id, questionNum, category: 'P44', severity: 'info', detail: 'answer与explanation相同' });
    }
    
    // 3. question字段污染
    if (/<tr><td>\d+\.<\/td><td>[A-D]<\/td>/.test(question)) {
      issues.push({ year, questionId: id, questionNum, category: 'P53', severity: 'error', detail: 'question混入答案表格' });
    }
    if (/##\s*\d+\.\s*解析/.test(question)) {
      issues.push({ year, questionId: id, questionNum, category: 'P53', severity: 'error', detail: 'question混入解析标题' });
    }
    if (/计算机专业基础综合考试真题思路分析/.test(question)) {
      issues.push({ year, questionId: id, questionNum, category: 'P53', severity: 'error', detail: 'question混入书名' });
    }
    
    // 4. 水印残留
    if (/关注.*计算机考研408.*公众号/.test(explanation)) {
      issues.push({ year, questionId: id, questionNum, category: 'P30', severity: 'warning', detail: 'explanation含公众号水印' });
    }
    if (/·\s*\d+\s*·/.test(explanation)) {
      issues.push({ year, questionId: id, questionNum, category: 'P30', severity: 'warning', detail: 'explanation含页码' });
    }
    
    // 5. 图片引用检查
    for (const img of relatedImages) {
      // 记录引用
      const refs = imageRefCount.get(img) || [];
      refs.push(id);
      imageRefCount.set(img, refs);
      
      // 检查文件是否存在
      if (!existingImages.has(img)) {
        issues.push({ year, questionId: id, questionNum, category: 'IMG', severity: 'error', detail: `图片不存在: ${path.basename(img)}` });
      }
    }
    
    // 6. LaTeX问题
    if (/\\left\\lfloor|\\right\\rfloor/.test(question + explanation + answer)) {
      issues.push({ year, questionId: id, questionNum, category: 'P51', severity: 'warning', detail: 'LaTeX floor函数未转换' });
    }
    if (/\\text\{/.test(question + explanation + answer)) {
      issues.push({ year, questionId: id, questionNum, category: 'P52', severity: 'warning', detail: 'LaTeX text命令未转换' });
    }
    
    // 7. <eq>标签
    if (/<eq>/.test(question + explanation)) {
      issues.push({ year, questionId: id, questionNum, category: 'P24', severity: 'warning', detail: '含<eq>标签' });
    }
    
    // 8. imageStatus不一致
    if (relatedImages.length > 0 && q.imageStatus === 'no_image') {
      issues.push({ year, questionId: id, questionNum, category: 'P34', severity: 'info', detail: '有图片但imageStatus=no_image' });
    }
    
    // 9. question长度异常
    if (question.length > 3000) {
      issues.push({ year, questionId: id, questionNum, category: 'LEN', severity: 'warning', detail: `question长度${question.length}字符` });
    }
  }
  
  // 10. 图片重复引用
  for (const [img, refs] of imageRefCount) {
    if (refs.length > 1) {
      issues.push({ year, questionId: refs[0], questionNum: 0, category: 'DUP', severity: 'error', detail: `${path.basename(img)}被${refs.length}道题引用: ${refs.join(', ')}` });
    }
  }
  
  return issues;
}

function main(): void {
  const years = [2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020];
  
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  2009-2020年真题全面审查报告');
  console.log('═══════════════════════════════════════════════════════════\n');
  
  const allIssues: Issue[] = [];
  const issuesByCategory = new Map<string, Issue[]>();
  const issuesByYear = new Map<number, Issue[]>();
  
  for (const year of years) {
    const issues = auditYear(year);
    allIssues.push(...issues);
    issuesByYear.set(year, issues);
    
    for (const issue of issues) {
      const list = issuesByCategory.get(issue.category) || [];
      list.push(issue);
      issuesByCategory.set(issue.category, list);
    }
  }
  
  // 按年份输出
  for (const year of years) {
    const issues = issuesByYear.get(year) || [];
    if (issues.length === 0) {
      console.log(`${year}年: ✅ 无问题`);
      continue;
    }
    
    const errors = issues.filter(i => i.severity === 'error');
    const warnings = issues.filter(i => i.severity === 'warning');
    const infos = issues.filter(i => i.severity === 'info');
    
    console.log(`\n── ${year}年 ── (${errors.length}错误, ${warnings.length}警告, ${infos.length}信息)`);
    
    // 只输出error和warning
    for (const issue of issues.filter(i => i.severity !== 'info')) {
      const icon = issue.severity === 'error' ? '❌' : '⚠️';
      const qStr = issue.questionNum > 0 ? `Q${issue.questionNum}` : '';
      console.log(`  ${icon} [${issue.category}] ${qStr}: ${issue.detail}`);
    }
  }
  
  // 按类别汇总
  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('  按类别汇总');
  console.log('═══════════════════════════════════════════════════════════\n');
  
  const categories = Array.from(issuesByCategory.entries()).sort((a, b) => b[1].length - a[1].length);
  for (const [cat, issues] of categories) {
    const errors = issues.filter(i => i.severity === 'error').length;
    const warnings = issues.filter(i => i.severity === 'warning').length;
    const years = new Set(issues.map(i => i.year)).size;
    console.log(`  ${cat}: ${issues.length}处 (${errors}错误 ${warnings}警告) 跨${years}年`);
  }
  
  // 统计
  const totalErrors = allIssues.filter(i => i.severity === 'error').length;
  const totalWarnings = allIssues.filter(i => i.severity === 'warning').length;
  const totalInfo = allIssues.filter(i => i.severity === 'info').length;
  
  console.log('\n═══════════════════════════════════════════════════════════');
  console.log(`  总计: ${allIssues.length}处问题`);
  console.log(`  错误: ${totalErrors} | 警告: ${totalWarnings} | 信息: ${totalInfo}`);
  console.log('═══════════════════════════════════════════════════════════');
}

main();
