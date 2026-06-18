/**
 * 基于实际可用图片修复映射
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QUESTIONS_DIR = __dirname;

/**
 * 从full.md解析题目图片映射
 */
function parseMdMapping(year: number): Map<number, number> {
  const mdDir = fs.readdirSync(QUESTIONS_DIR).find(d => d.startsWith(`${year}年`) && d.includes('.pdf-'));
  if (!mdDir) return new Map();
  
  const mdFile = path.join(QUESTIONS_DIR, mdDir, 'full.md');
  if (!fs.existsSync(mdFile)) return new Map();
  
  const content = fs.readFileSync(mdFile, 'utf-8');
  const lines = content.split('\n');
  const mapping = new Map<number, number>();
  let currentQuestion = 0;
  let currentImageCount = 0;
  
  for (const line of lines) {
    const questionMatch = line.match(/^(\d+)\.\s/);
    if (questionMatch) {
      if (currentQuestion > 0 && currentImageCount > 0) {
        mapping.set(currentQuestion, currentImageCount);
      }
      currentQuestion = parseInt(questionMatch[1]);
      currentImageCount = 0;
    }
    
    if (line.match(/!\[.*?\]\(images\/[^)]+\)/)) {
      currentImageCount++;
    }
  }
  
  if (currentQuestion > 0 && currentImageCount > 0) {
    mapping.set(currentQuestion, currentImageCount);
  }
  
  return mapping;
}

/**
 * 获取实际可用的图片文件
 */
function getAvailableImages(year: number): string[] {
  const imgsDir = path.join(QUESTIONS_DIR, '..', '..', '..', 'public', 'data', 'exams', `exam-408-${year}`, 'imgs');
  if (!fs.existsSync(imgsDir)) return [];
  return fs.readdirSync(imgsDir).filter(f => f.endsWith('.jpg')).sort();
}

/**
 * 修复exam.json
 */
function fixExamFile(year: number): number {
  const examFile = path.join(QUESTIONS_DIR, `${year}年计算机统考真题及解析_exam.json`);
  if (!fs.existsSync(examFile)) return 0;
  
  const mapping = parseMdMapping(year);
  const availableImages = getAvailableImages(year);
  
  if (mapping.size === 0 || availableImages.length === 0) return 0;
  
  const data = JSON.parse(fs.readFileSync(examFile, 'utf-8')) as Record<string, unknown>[];
  let fixed = 0;
  let imgIdx = 0;
  
  // 按题号顺序处理
  const sortedQuestions = Array.from(mapping.entries()).sort((a, b) => a[0] - b[0]);
  
  // 构建题号到图片的映射
  const questionImageMap = new Map<number, string[]>();
  for (const [questionNum, imageCount] of sortedQuestions) {
    const images: string[] = [];
    for (let i = 0; i < imageCount; i++) {
      if (imgIdx < availableImages.length) {
        images.push(`/data/exams/exam-408-${year}/imgs/${availableImages[imgIdx]}`);
        imgIdx++;
      }
    }
    if (images.length > 0) {
      questionImageMap.set(questionNum, images);
    }
  }
  
  // 更新exam.json
  for (const q of data) {
    const questionNum = parseInt(String(q.id || '').match(/-(\d{3})$/)?.[1] || '0');
    const expectedImages = questionImageMap.get(questionNum) || [];
    
    const currentImages = (q.relatedImages as string[]) || [];
    const currentStr = currentImages.join(',');
    const expectedStr = expectedImages.join(',');
    
    if (currentStr !== expectedStr) {
      q.relatedImages = expectedImages;
      fixed++;
    }
  }
  
  if (fixed > 0) {
    fs.writeFileSync(examFile, JSON.stringify(data, null, 2), 'utf-8');
  }
  
  return fixed;
}

function main(): void {
  const years = [2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020];
  
  console.log('═══════════════════════════════════════════');
  console.log('  基于实际可用图片修复映射');
  console.log('═══════════════════════════════════════════\n');
  
  let totalFixed = 0;
  
  for (const year of years) {
    const mapping = parseMdMapping(year);
    const availableImages = getAvailableImages(year);
    
    let totalExpected = 0;
    for (const count of mapping.values()) {
      totalExpected += count;
    }
    
    const fixed = fixExamFile(year);
    console.log(`${year}: MD期望${totalExpected}张, 实际${availableImages.length}张, 修复${fixed}题`);
    totalFixed += fixed;
  }
  
  console.log('\n═══════════════════════════════════════════');
  console.log(`  完成，共修复 ${totalFixed} 道题目`);
  console.log('═══════════════════════════════════════════');
}

main();
