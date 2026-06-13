/**
 * 修复 _exam.json 文件中的图片引用
 * 从 _raw.json 中提取图片 URL，填充到 _exam.json 的 relatedImages 字段
 */

import * as fs from 'fs';
import * as path from 'path';

interface RawPage {
  markdown: string;
  images: Record<string, string>;
  tables: unknown[];
  layout_regions: unknown[];
}

interface ExamQuestion {
  id: string;
  type: string;
  question: string;
  options: string[] | null;
  answer: string | string[];
  explanation: string;
  relatedImages: string[];
  subject: string;
  chapter: string;
  difficulty: number;
  imageStatus: string;
}

// 提取 markdown 中的图片引用
function extractImageRefs(markdown: string): string[] {
  const regex = /<img[^>]+src="([^"]+)"/g;
  const refs: string[] = [];
  let match;
  while ((match = regex.exec(markdown)) !== null) {
    refs.push(match[1]);
  }
  return refs;
}

// 从 raw 页面中获取图片 URL
function getImageUrl(rawPages: RawPage[], imgRef: string): string | null {
  for (const page of rawPages) {
    if (page.images[imgRef]) {
      return page.images[imgRef];
    }
  }
  return null;
}

// 修复单个 exam JSON 文件
function fixExamFile(examPath: string, rawPath: string): void {
  console.log(`Processing: ${examPath}`);

  const examData: ExamQuestion[] = JSON.parse(fs.readFileSync(examPath, 'utf-8'));
  const rawData: RawPage[] = JSON.parse(fs.readFileSync(rawPath, 'utf-8'));

  // 收集所有图片 URL
  const allImageUrls = new Map<string, string>();
  for (const page of rawData) {
    for (const [ref, url] of Object.entries(page.images)) {
      allImageUrls.set(ref, url);
    }
  }

  console.log(`  Found ${allImageUrls.size} images in raw file`);

  // 修复每个题目
  let fixedCount = 0;
  for (const question of examData) {
    const questionRefs = extractImageRefs(question.question);
    const explanationRefs = extractImageRefs(question.explanation);
    const allRefs = [...new Set([...questionRefs, ...explanationRefs])];

    if (allRefs.length > 0) {
      const relatedImages: string[] = [];
      for (const ref of allRefs) {
        const url = allImageUrls.get(ref);
        if (url) {
          relatedImages.push(url);
        } else {
          console.log(`  Warning: Image not found for ref: ${ref}`);
        }
      }

      question.relatedImages = relatedImages;
      question.imageStatus = relatedImages.length > 0 ? 'has_image' : 'no_image';
      fixedCount++;
    }
  }

  console.log(`  Fixed ${fixedCount} questions with images`);

  // 写回文件
  fs.writeFileSync(examPath, JSON.stringify(examData, null, 2), 'utf-8');
  console.log(`  Saved: ${examPath}`);
}

// 主函数
function main(): void {
  const questionsDir = path.join(__dirname);

  // 找到所有 _exam.json 和对应的 _raw.json 文件
  const examFiles = fs.readdirSync(questionsDir)
    .filter(f => f.endsWith('_exam.json') && !f.endsWith('.bak'))
    .map(f => ({
      exam: path.join(questionsDir, f),
      raw: path.join(questionsDir, f.replace('_exam.json', '_raw.json')),
    }))
    .filter(pair => fs.existsSync(pair.raw));

  console.log(`Found ${examFiles.length} exam files to process`);

  for (const pair of examFiles) {
    try {
      fixExamFile(pair.exam, pair.raw);
    } catch (error) {
      console.error(`Error processing ${pair.exam}:`, error);
    }
  }

  console.log('Done!');
}

main();
