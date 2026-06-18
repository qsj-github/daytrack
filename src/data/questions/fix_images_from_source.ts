/**
 * 基于MinerU源文件修复图片映射
 * 
 * 对齐2022标准：img_q{题号}_{序号}.jpg
 * 
 * 流程：
 * 1. 读取full.md获取每道题的图片数量
 * 2. 按顺序分配sequential图片
 * 3. 重命名为标准格式
 * 4. 更新exam.json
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
 * 获取sequential图片列表
 */
function getSequentialImages(year: number): string[] {
  const imgsDir = path.join(QUESTIONS_DIR, '..', '..', '..', 'public', 'data', 'exams', `exam-408-${year}`, 'imgs');
  if (!fs.existsSync(imgsDir)) return [];
  return fs.readdirSync(imgsDir).filter(f => f.endsWith('.jpg')).sort();
}

/**
 * 重命名图片文件为标准格式
 */
function renameImages(year: number, mapping: Map<number, number>): Map<string, string> {
  const imgsDir = path.join(QUESTIONS_DIR, '..', '..', '..', 'public', 'data', 'exams', `exam-408-${year}`, 'imgs');
  const sequentialImages = getSequentialImages(year);
  const renameMap = new Map<string, string>(); // oldName -> newName
  
  let seqIdx = 0;
  const sortedQuestions = Array.from(mapping.entries()).sort((a, b) => a[0] - b[0]);
  
  for (const [questionNum, imageCount] of sortedQuestions) {
    for (let i = 0; i < imageCount; i++) {
      if (seqIdx < sequentialImages.length) {
        const oldName = sequentialImages[seqIdx];
        const newName = `img_q${questionNum}_${i + 1}.jpg`;
        renameMap.set(oldName, newName);
        seqIdx++;
      }
    }
  }
  
  // 执行重命名
  for (const [oldName, newName] of renameMap) {
    const oldPath = path.join(imgsDir, oldName);
    const newPath = path.join(imgsDir, newName);
    if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
      fs.renameSync(oldPath, newPath);
    }
  }
  
  return renameMap;
}

/**
 * 更新exam.json中的图片引用
 */
function updateExamJson(year: number, mapping: Map<number, number>, renameMap: Map<string, string>): number {
  const examFile = path.join(QUESTIONS_DIR, `${year}年计算机统考真题及解析_exam.json`);
  if (!fs.existsSync(examFile)) return 0;
  
  const data = JSON.parse(fs.readFileSync(examFile, 'utf-8')) as Record<string, unknown>[];
  let fixed = 0;
  
  // 构建旧文件名到新文件名的映射
  const oldToNew = new Map<string, string>();
  for (const [oldName, newName] of renameMap) {
    oldToNew.set(`/data/exams/exam-408-${year}/imgs/${oldName}`, `/data/exams/exam-408-${year}/imgs/${newName}`);
  }
  
  for (const q of data) {
    const questionNum = parseInt(String(q.id || '').match(/-(\d{3})$/)?.[1] || '0');
    const expectedImageCount = mapping.get(questionNum) || 0;
    
    const currentImages = (q.relatedImages as string[]) || [];
    
    // 更新图片路径
    const newImages: string[] = [];
    for (const img of currentImages) {
      const newImg = oldToNew.get(img);
      if (newImg) {
        newImages.push(newImg);
      } else {
        // 检查是否已经是新格式
        if (img.includes(`img_q${questionNum}_`)) {
          newImages.push(img);
        }
      }
    }
    
    // 如果没有正确图片，根据mapping分配
    if (newImages.length === 0 && expectedImageCount > 0) {
      for (let i = 0; i < expectedImageCount; i++) {
        newImages.push(`/data/exams/exam-408-${year}/imgs/img_q${questionNum}_${i + 1}.jpg`);
      }
    }
    
    if (newImages.length > 0) {
      q.relatedImages = newImages;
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
  console.log('  基于MinerU源文件修复图片映射');
  console.log('  对齐2022标准：img_q{题号}_{序号}.jpg');
  console.log('═══════════════════════════════════════════\n');
  
  let totalFixed = 0;
  
  for (const year of years) {
    console.log(`\n── ${year}年 ──`);
    
    // 1. 解析full.md映射
    const mapping = parseMdMapping(year);
    if (mapping.size === 0) {
      console.log('  跳过: 无MD映射数据');
      continue;
    }
    
    let totalImages = 0;
    for (const count of mapping.values()) {
      totalImages += count;
    }
    console.log(`  MD映射: ${mapping.size}道题, ${totalImages}张图片`);
    
    // 2. 重命名图片
    const renameMap = renameImages(year, mapping);
    console.log(`  重命名: ${renameMap.size}张图片`);
    
    // 3. 更新exam.json
    const fixed = updateExamJson(year, mapping, renameMap);
    console.log(`  更新exam.json: ${fixed}道题目`);
    totalFixed += fixed;
  }
  
  console.log('\n═══════════════════════════════════════════');
  console.log(`  完成，共修复 ${totalFixed} 道题目`);
  console.log('═══════════════════════════════════════════');
}

main();
