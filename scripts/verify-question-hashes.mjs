import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const questionsDir = path.resolve(__dirname, '..', 'src', 'data', 'questions');
const hashFilePath = path.join(questionsDir, '_question_hashes.json');

function hashQuestion(q) {
  const str = JSON.stringify(q, Object.keys(q).sort());
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 16);
}

function getAllExamFiles() {
  return fs.readdirSync(questionsDir)
    .filter(f => f.endsWith('_exam.json'))
    .filter(f => !f.includes('王道'));
}

function generateBaseline() {
  const baseline = {};
  for (const file of getAllExamFiles()) {
    const filePath = path.join(questionsDir, file);
    const questions = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    baseline[file] = {};
    for (const q of questions) {
      baseline[file][q.id] = hashQuestion(q);
    }
  }
  fs.writeFileSync(hashFilePath, JSON.stringify(baseline, null, 2));
  console.log(`✅ 基线已生成: ${Object.keys(baseline).length} 个试卷`);
  let total = 0;
  for (const f in baseline) total += Object.keys(baseline[f]).length;
  console.log(`   共 ${total} 道题目哈希已记录`);
}

function verify(allowList = {}) {
  if (!fs.existsSync(hashFilePath)) {
    console.log('❌ 未找到哈希基线文件，请先生成');
    process.exit(1);
  }
  const baseline = JSON.parse(fs.readFileSync(hashFilePath, 'utf-8'));
  let unchanged = 0;
  let allowed = 0;
  let changed = 0;
  const changedDetails = [];

  for (const file of getAllExamFiles()) {
    const filePath = path.join(questionsDir, file);
    const questions = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    const fileAllowed = allowList[file] || [];
    for (const q of questions) {
      const expected = baseline[file]?.[q.id];
      const actual = hashQuestion(q);
      if (!expected) {
        console.log(`⚠️  新题目: ${file} -> ${q.id}`);
        continue;
      }
      if (expected === actual) {
        unchanged++;
      } else if (fileAllowed.includes(q.id)) {
        allowed++;
      } else {
        changed++;
        changedDetails.push({ file, id: q.id });
      }
    }
  }

  console.log(`\n=== 验证结果 ===`);
  console.log(`✅ 未修改: ${unchanged}`);
  console.log(`✅ 允许修改: ${allowed}`);
  console.log(`${changed > 0 ? '❌' : '✅'} 意外修改: ${changed}`);
  
  if (changedDetails.length > 0) {
    console.log(`\n❌ 以下题目被意外修改（不在允许列表中）:`);
    changedDetails.forEach(d => console.log(`   - ${d.file}: ${d.id}`));
    process.exit(1);
  }
  console.log('\n✅ 所有正常题目未被修改，验证通过');
}

function backup(filename) {
  const backupDir = path.join(questionsDir, '_backup');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const src = path.join(questionsDir, filename);
  const dest = path.join(backupDir, `${filename}.bak-${Date.now()}`);
  fs.copyFileSync(src, dest);
  console.log(`📦 已备份: ${filename} -> ${path.basename(dest)}`);
}

const cmd = process.argv[2];
if (cmd === 'baseline') {
  generateBaseline();
} else if (cmd === 'verify') {
  const allowArg = process.argv[3];
  const allowList = allowArg ? JSON.parse(allowArg) : {};
  verify(allowList);
} else if (cmd === 'backup') {
  const file = process.argv[3];
  if (!file) { console.log('用法: node verify-question-hashes.mjs backup <filename>'); process.exit(1); }
  backup(file);
} else {
  console.log('用法:');
  console.log('  node scripts/verify-question-hashes.mjs baseline    # 生成哈希基线');
  console.log('  node scripts/verify-question-hashes.mjs verify      # 验证无意外修改');
  console.log('  node scripts/verify-question-hashes.mjs backup <f>  # 备份文件');
}
