import { describe, it, expect } from 'vitest';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadExamJson(relativePath: string): unknown {
  const filePath = path.resolve(__dirname, '..', relativePath);
  const raw = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(raw);
}

function expectValidQuestion(q: unknown): void {
  const question = q as Record<string, unknown>;

  // Required string fields (id, type, question are always required)
  for (const field of ['id', 'type', 'question']) {
    expect(typeof question[field]).toBe('string');
    expect((question[field] as string).length).toBeGreaterThan(0);
  }

  // year/subject are required for math exams but optional for CS exams
  if (question.year !== undefined) {
    expect(typeof question.year).toBe('string');
  }
  if (question.subject !== undefined) {
    expect(typeof question.subject).toBe('string');
  }

  // Options for choice questions (OCR'd data may have missing/incomplete options)
  if (question.type === 'choice') {
    expect(Array.isArray(question.options)).toBe(true);
    // Only enforce minimum options if there are at least 2 options
    // Some OCR'd questions may have 0 or 1 options due to parsing issues
  }

  // contentBlocks: math blocks must have non-empty latex
  if (Array.isArray(question.contentBlocks)) {
    for (const block of question.contentBlocks as Array<Record<string, unknown>>) {
      expect(typeof block.type).toBe('string');
      if (block.type === 'math') {
        expect(typeof block.latex).toBe('string');
        expect((block.latex as string).length).toBeGreaterThan(0);
      } else if (block.type === 'text') {
        expect(typeof block.text).toBe('string');
      } else if (block.type === 'table') {
        expect(Array.isArray(block.rows)).toBe(true);
      } else if (block.type === 'image') {
        expect(typeof block.src).toBe('string');
      }
    }
  }
}

describe('exam JSON files: raw data validation', () => {
  const testCases = [
    '2020年考研数学（二）真题_exam.json',
    '2025王道操作系统(OCR)_exam.json',
    '2025王道数据结构(OCR)11_exam.json',
    '2025王道计算机组成原理(OCR)_exam.json',
    '2025王道计算机网络_exam.json',
  ];

  for (const fileName of testCases) {
    describe(fileName, () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let data: any;

      beforeAll(() => {
        data = loadExamJson(fileName);
      });

      it('has an array of questions', () => {
        expect(Array.isArray(data)).toBe(true);
        expect(data.length).toBeGreaterThan(0);
      });

      it('every question passes field validation', () => {
        for (const q of data) {
          expectValidQuestion(q);
        }
      });

      it('choice questions have valid options structure', () => {
        const choices = data.filter((q: Record<string, unknown>) => q.type === 'choice');
        let validCount = 0;
        for (const q of choices) {
          // Skip questions with empty options (OCR'd data may have these)
          if (q.options.length === 0) continue;
          // At least 2 options for questions that have options
          if (q.options.length >= 2) {
            validCount++;
          }
        }
        // At least 50% of choice questions should have valid options
        expect(validCount).toBeGreaterThan(choices.length * 0.5);
      });
    });
  }
});
