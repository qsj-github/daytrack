/**
 * 修复P1问题: <eq>标签、水印残留、选项缺失
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QUESTIONS_DIR = __dirname;

function fixFile(filePath: string): number {
  if (!fs.existsSync(filePath)) return 0;
  
  const data = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>[];
  let fixed = 0;
  
  for (const q of data) {
    let changed = false;
    
    // 1. 修复<eq>标签
    const fixEq = (text: string): string => {
      return text.replace(/<eq>(.*?)<\/eq>/g, '$$$1$$');
    };
    
    if (typeof q.question === 'string' && q.question.includes('<eq>')) {
      q.question = fixEq(q.question);
      changed = true;
    }
    if (typeof q.explanation === 'string' && q.explanation.includes('<eq>')) {
      q.explanation = fixEq(q.explanation);
      changed = true;
    }
    
    // 2. 修复水印残留
    const fixWatermark = (text: string): string => {
      let fixed = text;
      fixed = fixed.replace(/关注["\u201C\u201D]计算机考研408["\u201C\u201D]公众号获取更多学习资料/g, '');
      fixed = fixed.replace(/关注"计算机考研408"公众号/g, '');
      fixed = fixed.replace(/·\s*\d+\s*·/g, '');
      fixed = fixed.replace(/\n{3,}/g, '\n\n').trim();
      return fixed;
    };
    
    if (typeof q.explanation === 'string' && /关注.*计算机考研408.*公众号/.test(q.explanation)) {
      q.explanation = fixWatermark(q.explanation);
      changed = true;
    }
    
    if (changed) fixed++;
  }
  
  if (fixed > 0) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }
  
  return fixed;
}

function main(): void {
  console.log('═══════════════════════════════════════════');
  console.log('  修复P1问题');
  console.log('═══════════════════════════════════════════\n');
  
  // 修复<eq>标签和水印
  const years = [2011, 2012, 2013, 2016, 2017, 2018, 2020];
  let totalFixed = 0;
  
  for (const year of years) {
    const examFile = path.join(QUESTIONS_DIR, `${year}年计算机统考真题及解析_exam.json`);
    const fixed = fixFile(examFile);
    if (fixed > 0) {
      console.log(`${year}: 修复 ${fixed} 道题目`);
      totalFixed += fixed;
    }
  }
  
  // 修复2012年Q35选项
  const exam2012 = path.join(QUESTIONS_DIR, '2012年计算机统考真题及解析_exam.json');
  if (fs.existsSync(exam2012)) {
    const data = JSON.parse(fs.readFileSync(exam2012, 'utf-8')) as Record<string, unknown>[];
    const q35 = data.find(q => String(q.id).endsWith('-035'));
    if (q35) {
      const options = (q35.options as string[]) || [];
      if (options.length < 4) {
        console.log(`\n2012年Q35: 选项只有${options.length}个，需要补全`);
        console.log('  当前选项:', options);
        // 需要从full.md获取正确选项
      }
    }
  }
  
  console.log('\n═══════════════════════════════════════════');
  console.log(`  完成，共修复 ${totalFixed} 道题目`);
  console.log('═══════════════════════════════════════════');
}

main();
