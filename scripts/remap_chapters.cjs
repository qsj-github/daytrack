const fs = require('fs');
const path = require('path');

const SYLLABUS = {
  structures: {
    1: '第一章 绪论',
    2: '第二章 线性表',
    3: '第三章 栈、队列和数组',
    4: '第三章 栈、队列和数组',
    5: '第四章 树与二叉树',
    6: '第五章 图',
    7: '第六章 查找',
    8: '第七章 排序',
  },
  organization: {
    1: '第一章 计算机系统概述',
    2: '第二章 数据的表示和运算',
    3: '第三章 存储器层次结构',
    4: '第四章 指令系统',
    5: '第五章 中央处理器（CPU）',
    6: '第六章 总线和输入输出系统',
  },
  os: {
    1: '第一章 操作系统概述',
    2: '第二章 进程管理',
    3: '第三章 内存管理',
    4: '第四章 文件管理',
    5: '第五章 输入输出（I/O）管理',
  },
  network: {
    1: '第一章 计算机网络概述',
    2: '第二章 物理层',
    3: '第三章 数据链路层',
    4: '第四章 网络层',
    5: '第五章 传输层',
    6: '第六章 应用层',
  },
};

const NAMES = {
  structures: '数据结构',
  organization: '计算机组成原理',
  os: '操作系统',
  network: '计算机网络',
};

function remapChapter(oldChapter, subjectKey) {
  if (!oldChapter) return oldChapter;
  const numMatch = oldChapter.match(/^(\d+)\./);
  if (!numMatch) return oldChapter;
  const chNum = parseInt(numMatch[1], 10);
  const syllabusChapter = SYLLABUS[subjectKey][chNum];
  if (!syllabusChapter) return oldChapter;
  const suffix = oldChapter.replace(/^\d+\./, '').trim();
  return `${syllabusChapter} - ${suffix}`;
}

const FILES = {
  structures: '2025王道数据结构(OCR)11_exam.json',
  organization: '2025王道计算机组成原理(OCR)_exam.json',
  os: '2025王道操作系统(OCR)_exam.json',
  network: '2025王道计算机网络_exam.json',
};

const dataDir = path.join(__dirname, '..', 'src', 'data', 'questions');

for (const [subjectKey, fileName] of Object.entries(FILES)) {
  const filePath = path.join(dataDir, fileName);
  console.log(`\n=== ${NAMES[subjectKey]} ===`);

  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);
  const changes = {};

  for (const q of data) {
    if (!q.chapter) continue;
    const oldCh = q.chapter;
    const newCh = remapChapter(oldCh, subjectKey);
    if (oldCh !== newCh) {
      if (!changes[oldCh]) changes[oldCh] = { count: 0, newName: newCh };
      changes[oldCh].count++;
      q.chapter = newCh;
    }
  }

  for (const [oldCh, info] of Object.entries(changes)) {
    console.log(`  ${oldCh}  →  ${info.newName}  (${info.count}题)`);
  }

  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  console.log(`  ✅ 已保存 (${data.length} 题)`);
}

console.log('\n✅ 全部完成');
