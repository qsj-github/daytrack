/**
 * 基于顺序的P20图片映射修复
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QUESTIONS_DIR = __dirname;

/**
 * 从full.md读取图片顺序
 */
function getImageOrderFromMd(mdContent: string): { questionNum: number; imageCount: number }[] {
  const order: { questionNum: number; imageCount: number }[] = [];
  const lines = mdContent.split('\n');
  let currentQuestion = 0;
  let currentImageCount = 0;
  
  for (const line of lines) {
    // 检查是否是题号行
    const questionMatch = line.match(/^(\d+)\.\s/);
    if (questionMatch) {
      // 保存前一道题的图片数量
      if (currentQuestion > 0 && currentImageCount > 0) {
        order.push({ questionNum: currentQuestion, imageCount: currentImageCount });
      }
      currentQuestion = parseInt(questionMatch[1]);
      currentImageCount = 0;
    }
    
    // 检查是否是图片行
    if (line.match(/!\[.*?\]\(images\/[^)]+\)/)) {
      currentImageCount++;
    }
  }
  
  // 保存最后一道题
  if (currentQuestion > 0 && currentImageCount > 0) {
    order.push({ questionNum: currentQuestion, imageCount: currentImageCount });
  }
  
  return order;
}

/**
 * 获取sequential图片文件名
 */
function getSequentialImages(year: number): string[] {
  const imgsDir = path.join(QUESTIONS_DIR, '..', '..', '..', 'public', 'data', 'exams', `exam-408-${year}`, 'imgs');
  if (!fs.existsSync(imgsDir)) {
    return [];
  }
  return fs.readdirSync(imgsDir)
    .filter(f => f.endsWith('.jpg'))
    .sort();
}

/**
 * 修复单个exam.json文件
 */
function fixExamFile(year: number): { fixed: number; details: string[] } {
  const examFile = path.join(QUESTIONS_DIR, `${year}年计算机统考真题及解析_exam.json`);
  const mdDir = fs.readdirSync(QUESTIONS_DIR).find(d => d.startsWith(`${year}年`) && d.includes('.pdf-'));
  
  if (!mdDir) {
    return { fixed: 0, details: [`跳过 ${year}: 找不到PDF目录`] };
  }
  
  const mdFile = path.join(QUESTIONS_DIR, mdDir, 'full.md');
  if (!fs.existsSync(mdFile)) {
    return { fixed: 0, details: [`跳过 ${year}: 找不到full.md`] };
  }
  
  if (!fs.existsSync(examFile)) {
    return { fixed: 0, details: [`跳过 ${year}: 找不到exam.json`] };
  }
  
  // 读取文件
  const mdContent = fs.readFileSync(mdFile, 'utf-8');
  const examData = JSON.parse(fs.readFileSync(examFile, 'utf-8')) as Record<string, unknown>[];
  
  // 获取图片顺序
  const imageOrder = getImageOrderFromMd(mdContent);
  const sequentialImages = getSequentialImages(year);
  
  const details: string[] = [];
  let fixed = 0;
  let sequentialIndex = 0;
  
  // 为每道题分配正确的图片
  for (const { questionNum, imageCount } of imageOrder) {
    // 找到对应的exam题目
    const examId = `exam-${year}年计算机统考真题及解析-${questionNum.toString().padStart(3, '0')}`;
    const q = examData.find(item => item.id === examId);
    
    if (!q) continue;
    
    // 检查当前的relatedImages
    const currentImages = (q.relatedImages as string[]) || [];
    
    // 分配正确的sequential图片
    const newImages: string[] = [];
    for (let i = 0; i < imageCount; i++) {
      if (sequentialIndex < sequentialImages.length) {
        newImages.push(`/data/exams/exam-408-${year}/imgs/${sequentialImages[sequentialIndex]}`);
        sequentialIndex++;
      }
    }
    
    if (newImages.length > 0) {
      // 检查是否需要更新
      const currentImageStr = currentImages.join(',');
      const newImageStr = newImages.join(',');
      
      if (currentImageStr !== newImageStr) {
        q.relatedImages = newImages;
        details.push(`${examId}: ${currentImages.length}张 → ${newImages.length}张`);
        fixed++;
      }
    }
  }
  
  return { fixed, details };
}

// 主流程
function main(): void {
  const years = [2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020];
  
  console.log('═══════════════════════════════════════════');
  console.log('  P20图片匹配问题修复（基于顺序）');
  console.log('═══════════════════════════════════════════\n');
  
  let totalFixed = 0;
  
  for (const year of years) {
    console.log(`\n── ${year}年 ──`);
    
    const result = fixExamFile(year);
    
    if (result.fixed > 0) {
      // 写回文件
      const examFile = path.join(QUESTIONS_DIR, `${year}年计算机统考真题及解析_exam.json`);
      const examData = JSON.parse(fs.readFileSync(examFile, 'utf-8')) as Record<string, unknown>[];
      fs.writeFileSync(examFile, JSON.stringify(examData, null, 2), 'utf-8');
      
      console.log(`修复 ${result.fixed} 道题目`);
      for (const detail of result.details) {
        console.log(`  ${detail}`);
      }
      totalFixed += result.fixed;
    } else {
      console.log('无需修复');
    }
  }
  
  console.log('\n═══════════════════════════════════════════');
  console.log(`  修复完成，共修复 ${totalFixed} 道题目`);
  console.log('═══════════════════════════════════════════');
}

main();
