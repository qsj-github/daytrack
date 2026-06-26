/**
 * 修复英语二真题 P0 答案错误
 * 对照 MinerU full.md 答案速查表，修复已确认的答案错误
 *
 * 修复范围:
 * - 2022: 全45题答案错误（占位符模板）
 * - 2023: 全45题答案错误（占位符模板）
 * - 2016: Q41-45 错位（5题）
 * - 2018: Q41-45 错位（5题）
 *
 * 2019/2020: PDF 无答案速查表，无法从源文件修复（暂跳过）
 */
const fs = require('fs');
const path = require('path');

const QUESTIONS_DIR = path.join(__dirname, '..', 'src', 'data', 'questions');

// 已核实的正确答案（来自 MinerU full.md 答案速查表）
const CORRECT_ANSWERS = {
  2016: 'BBACDBADCAACBDCDACDBBBACAACADCDBDABBCDDCDFABE',
  2018: 'CABADABCDBABDCCCDACBACBDABBDCADACBDCCABDACEBF',
  2022: 'BBADCACCBBCDBAADADCDDCCBADACDACDBBBABDCCCEAFB',
  2023: 'BCADDDABBCCDCAABDBCAABBCDDACBDCDAABACDBADFBAG',
};

const FILE_MAP = {
  2016: '2016年英语二真题_exam.json',
  2018: '2018年英语二真题_exam.json',
  2022: '2022年英语二真题_exam.json',
  2023: '2023年英语二真题_exam.json',
};

let totalFixed = 0;

for (const [yearStr, correctAnswers] of Object.entries(CORRECT_ANSWERS)) {
  const year = parseInt(yearStr, 10);
  const file = FILE_MAP[year];
  const filePath = path.join(QUESTIONS_DIR, file);

  if (!fs.existsSync(filePath)) {
    console.log(`[跳过] ${file} 不存在`);
    continue;
  }

  const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  let fixedCount = 0;

  // 前45题为选择题（含 Part B 匹配题）
  for (let i = 0; i < 45; i++) {
    const q = data[i];
    if (!q) continue;

    const qNum = parseInt((q.id || '').match(/(\d+)$/)?.[1] || '0', 10);
    if (qNum !== i + 1) {
      console.log(`  [警告] ${year} Q${qNum} 位置异常（期望 ${i + 1}）`);
      continue;
    }

    const correctAns = correctAnswers[i];
    if (q.answer !== correctAns) {
      const oldAns = q.answer || '(空)';
      q.answer = correctAns;
      fixedCount++;
      if (fixedCount <= 5 || fixedCount === 45) {
        console.log(`  [修复] ${year} Q${qNum}: ${oldAns} -> ${correctAns}`);
      } else if (fixedCount === 6) {
        console.log(`  ... (后续修复省略)`);
      }
    }
  }

  if (fixedCount > 0) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
    console.log(`[完成] ${year}年: 修复 ${fixedCount} 题答案\n`);
    totalFixed += fixedCount;
  } else {
    console.log(`[无变更] ${year}年\n`);
  }
}

console.log(`=== 总计修复 ${totalFixed} 题答案 ===`);
