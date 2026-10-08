#!/usr/bin/env npx tsx
/**
 * 全量扫描真题图片资产完整性
 *
 *  1) missing-figure：题干提及"如下图"但无任何图片（图片丢失）
 *  2) orphan-file：素材目录中无人引用的文件（导入错位/冗余副本）
 *  3) duplicate-content：不同文件名内容相同（疑似错位产生的重复）
 *
 * 用法: npx tsx src/data/questions/scanImageAssets.ts
 */

import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
import {
  detectMissingFigures,
  collectReferencedImageFiles,
  findOrphanImageFiles,
  detectDuplicateImageContent,
} from './mineruPatternLibrary';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QUESTIONS_DIR = __dirname;
const PUBLIC_EXAMS_DIR = path.resolve(__dirname, '../../../public/data/exams');

const examJsonFiles = fs
  .readdirSync(QUESTIONS_DIR)
  .filter(f => f.endsWith('_exam.json'))
  .sort();

let totalMissing = 0;
let totalOrphans = 0;
let totalDupGroups = 0;
let scannedExams = 0;

for (const file of examJsonFiles) {
  const raw = fs.readFileSync(path.join(QUESTIONS_DIR, file), 'utf-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    console.error(`[跳过] ${file} JSON 解析失败:`, e);
    continue;
  }
  const questions = (
    Array.isArray(parsed) ? parsed : (parsed as { questions?: Record<string, unknown>[] }).questions ?? []
  ) as Record<string, unknown>[];
  if (questions.length === 0) continue;
  scannedExams++;

  const report: string[] = [];

  // 1) 缺图
  const missing = detectMissingFigures(questions);
  if (missing.length > 0) {
    totalMissing += missing.length;
    report.push(`  [缺图 ${missing.length}] ${missing.map(m => m.questionId).join(', ')}`);
  }

  // 收集该卷引用的素材目录（题干内嵌与 relatedImages 均可能带 examId）
  const referenced = collectReferencedImageFiles(questions);
  const examIds = new Set<string>();
  for (const q of questions) {
    const texts = [String(q.question ?? ''), String(q.answer ?? ''), String(q.explanation ?? '')];
    for (const img of (q.relatedImages as string[]) ?? []) texts.push(String(img));
    for (const text of texts) {
      for (const m of text.matchAll(/\/data\/exams\/([^/]+)\/imgs\//g)) {
        examIds.add(m[1]!);
      }
    }
  }

  for (const examId of examIds) {
    const dir = path.join(PUBLIC_EXAMS_DIR, examId, 'imgs');
    if (!fs.existsSync(dir)) continue;

    const dirFiles = fs.readdirSync(dir).filter(f => /\.(jpe?g|png|gif|webp)$/i.test(f));

    // 2) 孤儿文件
    const orphans = findOrphanImageFiles(dirFiles, referenced);
    if (orphans.length > 0) {
      totalOrphans += orphans.length;
      report.push(`  [孤儿文件 ${orphans.length}] ${dirFiles.length} 个文件中未被引用: ${orphans.join(', ')}`);
    }

    // 3) 同内容不同名（仅统计被引用的文件）
    const hashes = new Map<string, string>();
    for (const f of dirFiles) {
      if (!referenced.has(f)) continue;
      hashes.set(f, createHash('md5').update(fs.readFileSync(path.join(dir, f))).digest('hex'));
    }
    for (const dup of detectDuplicateImageContent(hashes)) {
      totalDupGroups++;
      report.push(`  [内容重复] ${examId}: ${dup.detail}`);
    }
  }

  if (report.length > 0) {
    console.log(`\n${file}（${questions.length} 题）`);
    for (const line of report) console.log(line);
  }
}

console.log(`\n=== 汇总：扫描 ${scannedExams} 卷 | 缺图 ${totalMissing} 题 | 孤儿文件 ${totalOrphans} 个 | 同内容重复组 ${totalDupGroups} ===`);
