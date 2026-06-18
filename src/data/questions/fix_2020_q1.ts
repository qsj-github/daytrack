/**
 * 修复2020年Q1问题 - 删除考试说明，重新编号
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const QUESTIONS_DIR = __dirname;

function main(): void {
  const examFile = path.join(QUESTIONS_DIR, '2020年计算机统考真题及解析_exam.json');
  const data = JSON.parse(fs.readFileSync(examFile, 'utf-8')) as Record<string, unknown>[];
  
  console.log('修复前:', data.length, '道题目');
  
  // 检查Q1
  const q1 = data[0];
  console.log('Q1 ID:', q1.id);
  console.log('Q1 question前100字:', String(q1.question).substring(0, 100));
  
  // 检查是否是考试说明
  const q1Text = String(q1.question || '');
  if (q1Text.includes('填（书）写部分必须使用') || q1Text.includes('考生须把试题册')) {
    console.log('\nQ1是考试说明，需要删除并重新编号');
    
    // 删除Q1
    data.shift();
    
    // 重新编号
    for (let i = 0; i < data.length; i++) {
      const oldId = String(data[i].id);
      const newNum = (i + 1).toString().padStart(3, '0');
      data[i].id = oldId.replace(/-\d{3}$/, `-${newNum}`);
    }
    
    console.log('修复后:', data.length, '道题目');
    
    // 保存
    fs.writeFileSync(examFile, JSON.stringify(data, null, 2), 'utf-8');
    console.log('已保存');
    
    // 验证
    const newData = JSON.parse(fs.readFileSync(examFile, 'utf-8')) as Record<string, unknown>[];
    console.log('\n验证:');
    console.log('新Q1 ID:', newData[0].id);
    console.log('新Q1 question前100字:', String(newData[0].question).substring(0, 100));
    console.log('新Q1 answer:', newData[0].answer);
  } else {
    console.log('Q1不是考试说明，无需修复');
  }
}

main();
