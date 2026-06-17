const fs = require('fs');
const path = require('path');

// Paths
const mdPath = path.join(__dirname, 'src/data/questions/2022年计算机统考真题及解析.pdf-613a4333-dc88-47a0-93c4-3aa93d8beac4/full.md');
const imgDir = path.join(__dirname, 'src/data/questions/2022年计算机统考真题及解析.pdf-613a4333-dc88-47a0-93c4-3aa93d8beac4/images');
const outPath = path.join(__dirname, 'src/data/questions/2022年计算机统考真题及解析_exam.json');

// Read markdown
const md = fs.readFileSync(mdPath, 'utf-8');
const lines = md.split('\n');

// Image mapping: question number -> image filenames
const imgMap = {
  7: ['b8799125c76f7235aaf92d6ac42b2c04a5170f1af6d6250205ff765939502b86.jpg'],  // AOE网
  8: ['a2b4ee0890f844e39a716f47bba5f6bae9d2b36f51bf82c28a56a6c26bfe8972.jpg'],  // B树
  36: ['c5108d203313d7b4d6db31a4035f05f7e2d07d83cc03b58020d2e49c3d11f4f6.jpg'], // 网络
  41: ['a3f5b718ac7729f5b22e78ab61dc45e1ac98e09d8e057836e32c8d571111d8f7.jpg'], // 二叉树
  43: ['bd2bbd8c28d4b1b387ba9d74f2e347ba4e2d51e74a9c14c10a2da78b87f9b379.jpg'], // 数据通路
  45: ['c119f6f16ff9240a2e8d9991b7224baac11a5f8441ee4b83f52a7b05dd25f2f4.jpg', 'f3678948002d021f52b7579dacbcd418851937aa573cebf7c2346c9c39dd92be.jpg'], // 文件系统(流程图+表格)
  46: ['f1f04b14f3d41481d8b245dc980876e2562d8c58cc7d21b388778b3c50b7bd7c.jpg'], // 信号量
  47: ['e2a00f08342cf2b04bf1b6a37009c889f2f1a8e223f6f537e7b2d70b1ebd5d4b.jpg'], // 网络拓扑
};

// Parse answer key from markdown (line ~675)
const answerKeyMatch = md.match(/1\.\s*B\s+2\.\s*D\s+3\.\s*B/);
let answers = {};
if (answerKeyMatch) {
  const answerSection = md.substring(answerKeyMatch.index, answerKeyMatch.index + 600);
  const pairs = answerSection.match(/(\d+)\.\s*([A-D])/g);
  if (pairs) {
    pairs.forEach(p => {
      const m = p.match(/(\d+)\.\s*([A-D])/);
      if (m) answers[parseInt(m[1])] = m[2];
    });
  }
}
console.log('Parsed answers:', Object.keys(answers).length);

// Parse essay question answers from solutions
// Q41-Q47 solutions start around line 679
const essayAnswers = {};
const essayExplanations = {};

// Find essay solutions section
let essayStart = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('41.') && lines[i].includes('【答案】')) {
    essayStart = i;
    break;
  }
}

if (essayStart >= 0) {
  // Parse each essay question
  for (let q = 41; q <= 47; q++) {
    const qPattern = new RegExp(`${q}\\.\\s*【答案】`);
    for (let i = essayStart; i < lines.length; i++) {
      if (qPattern.test(lines[i])) {
        // Extract answer - look for the answer content
        const answerMatch = lines[i].match(/【答案】\s*(.*?)(?=【|$)/);
        if (answerMatch) {
          essayAnswers[q] = answerMatch[1].trim();
        }
        // Collect explanation lines until next question or end
        let explanationLines = [];
        for (let j = i; j < lines.length; j++) {
          if (j > i && /^\d+\.\s*【/.test(lines[j])) break;
          if (lines[j].includes('【答案】') || lines[j].includes('【解析】')) {
            explanationLines.push(lines[j].replace(/【(答案|解析)】\s*/, '').trim());
          } else if (lines[j].trim() && !lines[j].startsWith('---')) {
            explanationLines.push(lines[j].trim());
          }
        }
        essayExplanations[q] = explanationLines.filter(l => l).join('\n');
        break;
      }
    }
  }
}

// Read images directory
const imgFiles = fs.existsSync(imgDir) ? fs.readdirSync(imgDir) : [];
console.log('Image files found:', imgFiles.length);

// Get current exam data
const examData = JSON.parse(fs.readFileSync(outPath, 'utf-8'));

// Fix each question
const fixed = examData.map((q, idx) => {
  const qNum = idx + 1;
  const fixedQ = { ...q };

  // Fix answer for choice questions (1-40)
  if (qNum <= 40 && !q.answer && answers[qNum]) {
    fixedQ.answer = answers[qNum];
  }

  // Fix answer for essay questions (41-47)
  if (qNum >= 41 && !q.answer && essayAnswers[qNum]) {
    fixedQ.answer = essayAnswers[qNum];
  }

  // Fix explanation for essay questions (41-47)
  if (qNum >= 41 && !q.explanation && essayExplanations[qNum]) {
    fixedQ.explanation = essayExplanations[qNum];
  }

  // Fix explanation for choice questions (1-40) - add brief explanation
  if (qNum <= 40 && !q.explanation) {
    // Add a placeholder - we'll fill these from markdown later
    fixedQ.explanation = '';
  }

  // Fix images
  if (imgMap[qNum]) {
    fixedQ.relatedImages = imgMap[qNum].map(img => `/data/images/${img}`);
    fixedQ.imageStatus = 'has_image';
  }

  return fixedQ;
});

// Write output
fs.writeFileSync(outPath, JSON.stringify(fixed, null, 2), 'utf-8');
console.log('Written fixed exam to', outPath);

// Summary
const stats = {
  total: fixed.length,
  withAnswer: fixed.filter(q => q.answer).length,
  withExplanation: fixed.filter(q => q.explanation).length,
  withImage: fixed.filter(q => q.imageStatus === 'has_image').length,
};
console.log('Stats:', stats);
