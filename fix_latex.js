/**
 * Fix LaTeX formatting issues in 408 CS exam JSON files.
 *
 * Common patterns:
 * 1. \mathrm chains outside $...$ (MATHRM_CHAIN_OUTSIDE_MATH)
 * 2. Broken \mathrm with $ in middle (BROKEN_MATHRM_DOLLAR)
 * 3. Odd $ count
 * 4. Text outside math mode
 * 5. $$ display math where inline $ intended
 */

const fs = require('fs');
const path = require('path');
const dir = 'src/data/questions';

// List of CS exam files (2009-2025)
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
 * Fix broken LaTeX in a text string.
 * Returns { fixed: string, changes: number }
 */
function fixLatex(text) {
  if (!text || typeof text !== 'string') return { fixed: text, changes: 0 };
  let result = text;
  let changes = 0;

  // --- Fix 1: \mathrm commands not wrapped in $...$ ---
  // Pattern: text \mathrm{...} text (no $ around)
  // Wrap them in $...$
  result = result.replace(/([^$])\b(\\mathrm\{)(?:[^}]*\})+(?!\$)/g, (match) => {
    // Make sure it's not already inside math mode
    // Count $ before this position
    const idx = result.indexOf(match);
    const before = result.substring(0, idx);
    const dollarCount = (before.match(/\$/g) || []).length;
    if (dollarCount % 2 === 0) {
      changes++;
      // Find the \mathrm chain and wrap it
      return match[0] + '$' + match.substring(1) + '$';
    }
    return match;
  });

  // --- Fix 2: Odd number of $ (exact fix per case) ---
  // Find all $ positions
  // --- Fix 3: \mathrm{...}$ -> should be $\mathrm{...}$ ---
  // Pattern: \mathrm{something}$ at position where no opening $
  result = result.replace(/(^|[^$])(\\mathrm\{[^}]*\})\$/g, (match, before, mathrm) => {
    // Check if this \mathrm is already inside math mode
    const idx = result.indexOf(match);
    const preText = result.substring(0, idx + before.length);
    const opens = (preText.match(/\$/g) || []).length;
    if (opens % 2 === 0) {
      // Outside math mode - need to wrap
      changes++;
      return before + '$' + mathrm + '$';
    }
    return match;
  });

  // --- Fix 4: $\mathrm{...}$\mathrm{...}$ (chain with broken $) ---
  // Pattern: $\mathrm{A}$\mathrm{B}$ -> $\mathrm{A}\mathrm{B}$
  // Three $ signs where one is in the middle of a \mathrm chain
  // This is the 2024 Q20 specific pattern
  result = result.replace(/\$(\\mathrm\{[^}]*\})\$(\\mathrm\{[^}]*\})\$/g, (match, math1, math2) => {
    changes++;
    return '$' + math1 + math2 + '$';
  });

  // --- Fix 5: $\mathrm{...}$text$ -> merge into one math block ---
  // When \mathrm is followed by $ that opens again immediately after closing
  // This handles "$\mathrm{M}\mathrm{B}$\mathrm{MB / s}$" type patterns
  // But we need to be careful. Let me use a more targeted approach.

  // --- Fix 6: $$ (double dollar) in inline context -> single $ ---
  // Display math $$ is not typically used in these explanations
  // Check for $$ that looks like it should be $
  result = result.replace(/\$\$([^$]*?)\$\$/g, (match, content) => {
    // Only if the content is short (inline, not display)
    if (content.length < 100 && !content.includes('\n')) {
      changes++;
      return '$' + content + '$';
    }
    return match;
  });

  // --- Fix 7: Specific fix for $...$$\n or \n$$...$ patterns ---
  // Where $$ appears mid-content due to OCR error
  result = result.replace(/\$\$([^$]*?[^$])\$/g, (match, content) => {
    if (content.length < 100 && !content.includes('\n')) {
      changes++;
      return '$' + content + '$';
    }
    return match;
  });

  return { fixed: result, changes };
}

/**
 * More targeted fix: scan each question's fields, identify issues, fix them.
 */
function fixQuestion(question, file) {
  const changes = [];
  const fields = ['question', 'explanation', 'answer'];

  for (const field of fields) {
    if (!question[field]) continue;
    const original = question[field];
    const { fixed, changes: ch } = fixLatex(original);
    if (ch > 0) {
      question[field] = fixed;
      changes.push({ field, original, fixed });
    }
  }

  return changes;
}

// Main processing
let totalChanges = 0;
const perFile = {};

for (const file of EXAM_FILES) {
  const fp = path.join(dir, file);
  if (!fs.existsSync(fp)) {
    console.log(`SKIP: ${file} (not found)`);
    continue;
  }

  const content = fs.readFileSync(fp, 'utf-8');
  const data = JSON.parse(content);
  let fileChanges = 0;

  for (const q of data) {
    const changes = fixQuestion(q, file);
    fileChanges += changes.length;
  }

  if (fileChanges > 0) {
    fs.writeFileSync(fp, JSON.stringify(data, null, 2), 'utf-8');
    console.log(`${file}: ${fileChanges} changes`);
    totalChanges += fileChanges;
    perFile[file] = fileChanges;
  } else {
    console.log(`${file}: no changes`);
  }
}

console.log(`\nTotal changes: ${totalChanges}`);
console.log('Files modified:', Object.keys(perFile).join(', '));
