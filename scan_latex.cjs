const fs = require('fs');
const path = require('path');
const dir = 'src/data/questions';
const files = fs.readdirSync(dir).filter(f => f.includes('计算机') && f.endsWith('.json'));

const issues = [];
let totalQ = 0;

for (const file of files) {
  const content = fs.readFileSync(path.join(dir, file), 'utf-8');
  const data = JSON.parse(content);

  for (const q of data) {
    totalQ++;
    const fields = ['question', 'explanation', 'answer'];
    for (const f of fields) {
      if (!q[f]) continue;
      const text = q[f];

      // Split by $ to track math mode (use regex to find $ not preceded by backslash)
      // Split by $ while keeping the delimiters
      let fixNeeded = 0;
      let dollarCount = 0;
      let dollarPositions = [];
      for (let i = 0; i < text.length; i++) {
        if (text[i] === '$') {
          // Check it's not escaped
          if (i === 0 || text[i-1] !== '\\') {  // Actually this checks \$ which is escaped
            // Wait: In JSON string, \$ means literal $ in LaTeX
            // But in the parsed string, $ just means $... so no escaping
            // Actually the JSON content has $ literally (no backslash before it)
          }
        }
      }
    }
  }
}

// Let me do this more simply - just count $ in each relevant field
const results = [];
for (const file of files) {
  const content = fs.readFileSync(path.join(dir, file), 'utf-8');
  const data = JSON.parse(content);

  for (const q of data) {
    for (const f of ['question', 'explanation', 'answer']) {
      if (!q[f]) continue;
      const text = q[f];
      // Count unescaped $
      const dollars = [];
      for (let i = 0; i < text.length; i++) {
        if (text[i] === '$') { dollars.push(i); }
      }
      if (dollars.length % 2 !== 0) {
        results.push({ file, qid: q.id, field: f, type: 'ODD_DOLLAR', text: text.substring(0, 150) });
      }
    }
  }
}
console.log(JSON.stringify(results, null, 2));
console.log('\n--- Summary ---');
console.log('Total odd-dollar issues:', results.length);
