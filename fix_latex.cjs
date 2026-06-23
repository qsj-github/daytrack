/**
 * Fix LaTeX formatting issues in 408 CS exam JSON files.
 *
 * Patterns to fix (single-pass scanner approach):
 * 1. \mathrm{...} or \text{...} OUTSIDE math mode → wrap in $...$
 * 2. $\mathrm{xxx}$\mathrm{yyy}$ → merge: $\mathrm{xxx}\mathrm{yyy}$ (steal previous $)
 * 3. $\mathrm{xxx}...text...\mathrm{yyy}$ → already valid math
 * 4. Stray braces and empty math: cleanup
 *
 * Key insight: regex chaining breaks \mathrm chains. Use character scanner
 * that tracks math mode properly.
 */

const fs = require('fs');
const path = require('path');
const DIR = 'src/data/questions';

const EXAM_FILES = [
  '2009年计算机统考真题及解析_exam.json',
  '2010年计算机统考真题及解析_exam.json',
  '2011年计算机统考真题及解析_exam.json',
  '2012年计算机统考真题及解析_exam.json',
  '2013年计算机统考真题及解析_exam.json',
  '2014年计算机统考真题及解析_exam.json',
  '2015年计算机统考真题及解析_exam.json',
  '2016年计算机统考真题及解析_exam.json',
  '2017年计算机统考真题及解析_exam.json',
  '2018年计算机统考真题及解析_exam.json',
  '2019年计算机统考真题及解析_exam.json',
  '2020年计算机统考真题及解析_exam.json',
  '2021年计算机统考真题及解析_exam.json',
  '2022年计算机统考真题及解析_exam.json',
  '2023年计算机统考真题及解析_exam.json',
  '2024年计算机统考真题及解析_exam.json',
  '2025年计算机统考真题及解析_exam.json',
];

/**
 * Collect all consecutive \mathrm{...} or \text{...} commands starting at pos.
 * Returns { text, end } where end is the position after the last }.
 */
function collectCmdChain(text, pos) {
  let cmds = '';
  let end = pos;
  while (end < text.length) {
    let found = false;
    for (const prefix of ['\\mathrm', '\\text']) {
      if (text.startsWith(prefix + '{', end)) {
        cmds += prefix + '{';
        end += prefix.length + 1;
        let depth = 1;
        while (end < text.length && depth > 0) {
          if (text[end] === '{') depth++;
          else if (text[end] === '}') depth--;
          if (depth > 0) cmds += text[end];
          end++;
        }
        cmds += '}';
        found = true;
        break;
      }
    }
    if (!found) break;
  }
  return { text: cmds, end };
}

/**
 * Fix ALL LaTeX patterns in one single-pass scan.
 * Strategy: track math mode ($ count), when we find \mathrm/\text outside
 * math mode, collect the chain and wrap in $...$. If previous char was a
 * closing $, steal it instead (merge into same math block). Skip trailing
 * $ that was the original broken closing delimiter.
 */
function fixLatexFull(text) {
  if (!text) return text;
  let r = '';
  let inMath = false;
  let i = 0;

  while (i < text.length) {
    if (text[i] === '$') {
      inMath = !inMath;
      r += '$';
      i++;
    }
    else if (text[i] === '\\' && !inMath &&
             (text.startsWith('\\mathrm{', i) || text.startsWith('\\text{', i))) {
      const { text: cmds, end } = collectCmdChain(text, i);

      // Does this chain have a trailing $?
      let skipTrailingDollar = false;
      let afterEnd = end;
      if (afterEnd < text.length && text[afterEnd] === '$') {
        skipTrailingDollar = true;
        afterEnd++;
      }

      // Is previous char a closing $? If so, steal it (merge math blocks)
      if (r.endsWith('$')) {
        // Remove the closing $ — we extend the already-open math block
        r = r.slice(0, -1);
        r += cmds;
        // Close math — our own $
        r += '$';
        // Skip the trailing $ if present
        i = skipTrailingDollar ? afterEnd : end;
      } else {
        r += '$' + cmds + '$';
        i = skipTrailingDollar ? afterEnd : end;
      }
    }
    else {
      r += text[i];
      i++;
    }
  }

  // Cleanup pass: remove empty math $ $, fix triple $$
  r = r.replace(/\$\s+\$/g, '');
  r = r.replace(/\$\$\$/g, '$$');
  // Fix stray }}}$ patterns
  r = r.replace(/\$\}\$/g, '$');

  return r;
}

/**
 * Fix each question's text fields.
 * Returns array of {field, original, fixed}
 */
function fixQuestion(q) {
  const changes = [];
  const fields = ['question', 'explanation', 'answer'];

  for (const field of fields) {
    if (!q[field] || typeof q[field] !== 'string') continue;
    const original = q[field];
    const fixed = fixLatexFull(original);
    if (fixed !== original) {
      q[field] = fixed;
      changes.push({ field, original, fixed });
    }
  }

  return changes;
}

// Main
let totalChanges = 0;
const perFile = {};

for (const file of EXAM_FILES) {
  const fp = path.join(DIR, file);
  if (!fs.existsSync(fp)) {
    console.log(`SKIP: ${file}`);
    continue;
  }

  const content = fs.readFileSync(fp, 'utf-8');
  const data = JSON.parse(content);
  let fileChanges = 0;

  // Support both array and object-with-numeric-keys
  const questions = Array.isArray(data) ? data : Object.values(data).filter(v => v && typeof v === 'object' && v.id);

  for (const q of questions) {
    const changes = fixQuestion(q);
    fileChanges += changes.length;
  }

  if (fileChanges > 0) {
    // Preserve original structure (array or object)
    const output = JSON.stringify(data, null, 2);
    try { JSON.parse(output); } catch (e) { console.error(`INVALID JSON for ${file}:`, e.message); continue; }
    fs.writeFileSync(fp, output, 'utf-8');
    console.log(`${file}: ${fileChanges} changes`);
    totalChanges += fileChanges;
    perFile[file] = fileChanges;
  } else {
    console.log(`${file}: no changes`);
  }
}

console.log('\n=== Summary ===');
console.log(`Total changes: ${totalChanges}`);
for (const [f, c] of Object.entries(perFile)) {
  console.log(`  ${f}: ${c}`);
}
