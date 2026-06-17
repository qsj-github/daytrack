const fs = require('fs');
const data = JSON.parse(fs.readFileSync('src/data/questions/2021年计算机统考真题及解析_exam.json', 'utf8'));
console.log('Total questions:', data.length);
console.log('First 5 IDs:', data.slice(0, 5).map(q => q.id));
console.log('Last 5 IDs:', data.slice(-5).map(q => q.id));
// Check for any questions missing required fields
let missing = 0;
for (const q of data) {
  if (!q.id || !q.question) {
    missing++;
    console.log('Missing fields:', q.id, Object.keys(q));
  }
}
console.log('Questions with missing fields:', missing);
