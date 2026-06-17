const { enrichQuestion } = require('./src/data/questions/index.ts');

const raw = {
  id: 'test-001',
  type: 'choice',
  question: '<p>已知头指针 h 指向一个带头结点的非空单循环链表，结点结构为</p>\n\n<div style="text-align: center;"><img src="/data/exams/exam-408-2021/imgs/img_2021_01.jpg" alt="Image" width="9%" /></div>\n\n其中 next 是指向直接后继结点的指针。',
  options: null,
  answer: 'B',
  explanation: null,
  relatedImages: ['/data/exams/exam-408-2021/imgs/img_2021_01.jpg']
};

const q = enrichQuestion(raw, 'exam', 'test');
console.log('=== contentBlocks ===');
q.contentBlocks?.forEach((b, i) => {
  if (b.type === 'image') console.log(i, 'image:', b.src);
  else if (b.type === 'text') console.log(i, 'text:', JSON.stringify(b.text).substring(0, 100));
  else console.log(i, b.type);
});
console.log('=== relatedImages ===');
console.log(q.relatedImages);
