/**
 * 修复英语二真题噪音问题
 * P2-1: Q48 题干末尾 Section 噪音 + 图表内容噪音
 * P2-2: 阅读题干 LaTeX \_ 残留
 * P2-3: Text 1 passage Directions 噪音 (2018/2019)
 * P2-4: Q46 passage (15 points) 噪音
 *
 * 对照 MinerU 源文件 full.md 的标准格式进行清理
 */
const fs = require('fs');
const path = require('path');

const QUESTIONS_DIR = path.join(__dirname, '..', 'src', 'data', 'questions');

const FILES = [
  '2014年英语二真题_exam.json',
  '2015年英语二真题_exam.json',
  '2016年英语二真题_exam.json',
  '2017年英语二真题_exam.json',
  '2018年英语二真题_exam.json',
  '2019年英语二真题_exam.json',
  '2020年英语二真题_exam.json',
  '2021年英语二真题_exam.json',
  '2022年英语二真题_exam.json',
  '2023年英语二真题_exam.json',
  '2024年英语二真题_exam.json',
];

const stats = {
  q48_section_noise: 0,
  q48_chart_noise: 0,
  latex_underscore: 0,
  text1_directions: 0,
  q46_points_prefix: 0,
};

// P2-1: 清理 Q48 题干末尾的 Section 噪音 + 图表内容噪音
function cleanQ48Noise(question) {
  let q = question;
  let changed = false;

  // 移除末尾的 Section 噪音（可能多行）
  // 模式: \nSection I Use of English / \nSection II Reading Comprehension / 等
  const sectionNoise = /\n+Section\s+[IVX]+\s+[A-Za-z\s]+$/g;
  // 循环移除（可能有多个 Section 行）
  while (sectionNoise.test(q)) {
    sectionNoise.lastIndex = 0;
    const before = q;
    q = q.replace(sectionNoise, '');
    if (q !== before) {
      changed = true;
      stats.q48_section_noise++;
    } else {
      break;
    }
  }

  // 移除末尾的图表标题/内容噪音（2018/2020 等年份）
  // 2018: "\n2017 年某市消费者选择餐厅时的关注因素"
  // 2020: 图片alt + "\n学习知识59.5%\n某高校学生手机阅读目的调查"
  const chartTitleNoise = /\n+[\d]{4}\s*年[^\n]*$/;
  if (chartTitleNoise.test(q)) {
    q = q.replace(chartTitleNoise, '');
    changed = true;
    stats.q48_chart_noise++;
  }

  // 移除 2020 年的图表数据噪音
  // 模式: "\n学习知识59.5%\n某高校学生手机阅读目的调查" 等
  const chartDataNoise = /\n+[^\n]*\d+\.?\d*%[^\n]*\n[^\n]*调查[^\n]*$/;
  if (chartDataNoise.test(q)) {
    q = q.replace(chartDataNoise, '');
    changed = true;
    stats.q48_chart_noise++;
  }

  // 移除 trailing 图片 alt 标记 (2019/2020 的 ![](images/...) 残留)
  // 注意：relatedImages 已单独存储，题干里的 ![](...) 应移除
  const imgAltNoise = /\n*!\[\]\([^)]*\)\s*$/;
  if (imgAltNoise.test(q)) {
    q = q.replace(imgAltNoise, '');
    changed = true;
    stats.q48_chart_noise++;
  }

  return changed ? q : question;
}

// P2-2: 清理题干 LaTeX \_ 残留 (应为 _)
function cleanLatexUnderscore(text) {
  if (!text || !text.includes('\\_')) return text;
  // \_ 是 LaTeX 转义的下划线，在纯文本中应为 _
  // 注意：不要影响 $$...$$ 或 $...$ 内的 LaTeX
  // 但英语真题的 \_ 都是 Markdown 转义，直接替换
  const before = text;
  const after = text.replace(/\\_/g, '_');
  if (before !== after) {
    stats.latex_underscore++;
  }
  return after;
}

// P2-3: 清理 Text passage 开头的 Directions 噪音 (2018/2019)
// 实际噪音格式: "Answer the questions after each text by choosing A, B, C\n\nor D. "
// 或 "Directions:\nRead the following...\n\n"
function cleanDirectionsNoise(passage) {
  if (!passage) return passage;
  let result = passage;
  let changed = false;

  // 模式1: "Answer the questions after each text by choosing A, B, C\n\nor D. "
  // 或 "Answer the questions after each text by choosing A, B,\n\nC or D. "
  // Directions 部分内容混入 passage，后面直接接正文
  const answerNoise = /^Answer the questions after each text by choosing A,\s*B,?\s*\n*\s*C?\s*or\s*D\.?\s*/i;
  if (answerNoise.test(result)) {
    result = result.replace(answerNoise, '');
    changed = true;
  }

  // 模式2: "Directions:\nRead the following...\n\n" 完整 Directions
  const directionsNoise = /^Directions\s*:?\s*\n+Read the following[^\n]*\n+/i;
  if (directionsNoise.test(result)) {
    result = result.replace(directionsNoise, '');
    changed = true;
  }

  // 模式3: "Read the following four texts. Answer the questions...ANSWER SHEET. (40 points)\n\n"
  const readFollowingNoise = /^Read the following four texts\.\s*Answer the questions[^\n]*ANSWER SHEET\.?\s*\(?\s*40\s*points\s*\)?\s*\n+/i;
  if (readFollowingNoise.test(result)) {
    result = result.replace(readFollowingNoise, '');
    changed = true;
  }

  if (changed) stats.text1_directions++;
  return changed ? result : passage;
}

// P2-4: 清理 Q46 passage 的 (15 points) 噪音
function cleanPointsPrefix(passage) {
  if (!passage) return passage;
  // 模式: 开头的 "46. Directions:\nTranslate the following...\n(15 points)\n\n" 噪音
  // 或单独的 "(15 points)\n\n" 前缀
  const pointsNoise = /^(46\.\s*Directions\s*:?\s*\n+Translate the following[^\n]*\n+)?\(?\s*15\s*points\s*\)?\s*\n+/i;
  if (pointsNoise.test(passage)) {
    stats.q46_points_prefix++;
    return passage.replace(pointsNoise, '');
  }
  return passage;
}

// 主处理函数
let totalChanges = 0;

for (const file of FILES) {
  const filePath = path.join(QUESTIONS_DIR, file);
  if (!fs.existsSync(filePath)) {
    console.log(`[跳过] ${file} 不存在`);
    continue;
  }

  const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  let fileChanges = 0;

  for (const q of data) {
    const qNum = parseInt((q.id || '').match(/(\d+)$/)?.[1] || '0', 10);

    // P2-1: Q48 清理 Section 噪音
    if (qNum === 48 && q.question) {
      const cleaned = cleanQ48Noise(q.question);
      if (cleaned !== q.question) {
        q.question = cleaned;
        fileChanges++;
      }
    }

    // P2-2: 题干 LaTeX \_ 残留（所有题号）
    if (q.question) {
      const cleaned = cleanLatexUnderscore(q.question);
      if (cleaned !== q.question) {
        q.question = cleaned;
        fileChanges++;
      }
    }
    // 选项中的 \_ 残留
    if (Array.isArray(q.options)) {
      let optChanged = false;
      const newOpts = q.options.map(opt => {
        const cleaned = cleanLatexUnderscore(opt);
        if (cleaned !== opt) optChanged = true;
        return cleaned;
      });
      if (optChanged) {
        q.options = newOpts;
        fileChanges++;
      }
    }
    // passage 中的 \_ 残留
    if (q.passage) {
      const cleaned = cleanLatexUnderscore(q.passage);
      if (cleaned !== q.passage) {
        q.passage = cleaned;
        fileChanges++;
      }
    }

    // P2-3: Reading Comprehension Part A passage Directions 噪音
    // Directions 通常只在 Section 开头出现一次，被混入第一篇 Text 的 passage
    // 对所有 Reading 题尝试清理（正则仅在匹配时修改，不会误伤）
    if (q.section && q.section.includes('Reading Comprehension Part A') && q.passage) {
      const cleaned = cleanDirectionsNoise(q.passage);
      if (cleaned !== q.passage) {
        q.passage = cleaned;
        fileChanges++;
      }
    }

    // P2-4: Q46 passage (15 points) 噪音
    if (qNum === 46 && q.passage) {
      const cleaned = cleanPointsPrefix(q.passage);
      if (cleaned !== q.passage) {
        q.passage = cleaned;
        fileChanges++;
      }
    }
    // Q46 question 也可能有 (15 points) 噪音（Directions 部分）
    if (qNum === 46 && q.question) {
      // 清理 "46. Directions:\nTranslate...\n(15 points)\n\n" 形式
      const qPointsNoise = /^46\.\s*Directions\s*:?\s*\n+Translate the following[^\n]*\n+\(?\s*15\s*points\s*\)?\s*\n+/i;
      if (qPointsNoise.test(q.question)) {
        q.question = q.question.replace(qPointsNoise, '');
        fileChanges++;
      }
    }
  }

  if (fileChanges > 0) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
    console.log(`[修复] ${file}: ${fileChanges} 处变更`);
    totalChanges += fileChanges;
  } else {
    console.log(`[无变更] ${file}`);
  }
}

console.log('\n=== 修复统计 ===');
console.log(`Q48 Section 噪音: ${stats.q48_section_noise}`);
console.log(`Q48 图表噪音: ${stats.q48_chart_noise}`);
console.log(`LaTeX \\_ 残留: ${stats.latex_underscore}`);
console.log(`Text1 Directions 噪音: ${stats.text1_directions}`);
console.log(`Q46 (15 points) 噪音: ${stats.q46_points_prefix}`);
console.log(`总变更: ${totalChanges}`);
