/**
 * 修复exam.json中的图片引用 - 基于实际存在的图片文件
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
 * 获取实际存在的图片文件
 */
function getExistingImages(year: number): Map<string, boolean> {
  const imgsDir = path.join(QUESTIONS_DIR, '..', '..', '..', 'public', 'data', 'exams', `exam-408-${year}`, 'imgs');
  if (!fs.existsSync(imgsDir)) return new Map();
  
  const files = fs.readdirSync(imgsDir).filter(f => f.endsWith('.jpg'));
  const result = new Map<string, boolean>();
  for (const f of files) {
    result.set(`/data/exams/exam-408-${year}/imgs/${f}`, true);
  }
  return result;
}

/**
 * 修复exam.json
 */
function fixExamFile(year: number): number {
  const examFile = path.join(QUESTIONS_DIR, `${year}年计算机统考真题及解析_exam.json`);
  if (!fs.existsSync(examFile)) return 0;
  
  const mapping = parseMdMapping(year);
  const existingImages = getExistingImages(year);
  
  if (mapping.size === 0) return 0;
  
  const data = JSON.parse(fs.readFileSync(examFile, 'utf-8')) as Record<string, unknown>[];
  let fixed = 0;
  
  for (const q of data) {
    const questionNum = parseInt(String(q.id || '').match(/-(\d{3})$/)?.[1] || '0');
    const expectedImageCount = mapping.get(questionNum) || 0;
    
    const currentImages = (q.relatedImages as string[]) || [];
    
    // 构建期望的图片列表
    const expectedImages: string[] = [];
    for (let i = 0; i < expectedImageCount; i++) {
      const imgPath = `/data/exams/exam-408-${year}/imgs/img_q${questionNum}_${i + 1}.jpg`;
      if (existingImages.has(imgPath)) {
        expectedImages.push(imgPath);
      }
    }
    
    // 检查是否需要更新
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
  console.log('  修复exam.json图片引用');
  console.log('═══════════════════════════════════════════\n');
  
  let totalFixed = 0;
  
  for (const year of years) {
    const fixed = fixExamFile(year);
    console.log(`${year}: 修复 ${fixed} 道题目`);
    totalFixed += fixed;
  }
  
  console.log('\n═══════════════════════════════════════════');
  console.log(`  完成，共修复 ${totalFixed} 道题目`);
  console.log('═══════════════════════════════════════════');
}

main();
