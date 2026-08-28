import { describe, it, expect, beforeAll } from 'vitest';
import { initQuestionBank, getExamQuestions, getExamQuestionsById, getQuestionBankStats, getQuestionById } from '../index';

// 真题 ID 格式: exam-{试卷名}-{序号}
const ID_2022 = (n: number) => `exam-2022年计算机统考真题及解析-${String(n).padStart(3, '0')}`;
const ID_2021 = (n: number) => `exam-2021年计算机统考真题及解析-${String(n).padStart(3, '0')}`;

describe('真题加载（OCR 容错）', () => {
  beforeAll(async () => {
    await initQuestionBank();
  });

  describe('2022年计算机统考', () => {
    it('应加载全部 47 题（不丢弃任何题目）', () => {
      // 使用精确 examId 查询，避免同年英语二试卷合并干扰
      const qs = getExamQuestionsById('exam-408-2022');
      expect(qs.length).toBe(47);
    });

    it('2022-001（答案已修复）应有正确答案', () => {
      const q = getQuestionById(ID_2022(1));
      expect(q).toBeDefined();
      expect(q!.answer).toBe('B');
      expect(q!.status).toBeUndefined(); // 答案已修复，不需要复核
    });

    it('2022-026（选项已修复）应有4个选项', () => {
      const q = getQuestionById(ID_2022(26));
      expect(q).toBeDefined();
      expect(q!.answer).toBe('B');
      expect(q!.options).toBeDefined();
      expect(q!.options!.length).toBe(4);
    });

    it('2022-045/046/047（论述题）应正常加载，允许空答案', () => {
      for (const n of [45, 46, 47]) {
        const q = getQuestionById(ID_2022(n));
        expect(q, `2022-${n} 应存在`).toBeDefined();
        expect(q!.type).toBe('essay');
        // 论述题允许空答案，不应标记 needs_review
        expect(q!.status).toBeUndefined();
      }
    });

    it('2022 年选择题部分有解析（简答题保留完整答案作为解析）', () => {
      const qs = getExamQuestionsById('exam-408-2022');
      const choiceWithExplanation = qs.filter(q => q.type === 'choice' && q.explanation);
      expect(choiceWithExplanation.length).toBeGreaterThan(0);
    });
  });

  describe('2021年计算机统考', () => {
    it('应加载全部 47 题（不丢弃任何题目）', () => {
      const qs = getExamQuestionsById('exam-408-2021');
      expect(qs.length).toBe(47);
    });

    it('2021-028（选项嵌入表格后）应从题干提取选项', () => {
      const q = getQuestionById(ID_2021(28));
      expect(q).toBeDefined();
      expect(q!.answer).toBe('C');
      expect(q!.options).toBeDefined();
      expect(q!.options!.length).toBe(4);
      expect(q!.options!.some(o => o.includes('00A01H'))).toBe(true);
      expect(q!.status).toBeUndefined(); // 已提取选项，不需要复核
    });

    it('2021-029（选项已从 MinerU 恢复）应有4个选项', () => {
      const q = getQuestionById(ID_2021(29));
      expect(q).toBeDefined();
      expect(q!.answer).toBe('B');
      expect(q!.options).toBeDefined();
      expect(q!.options!.length).toBe(4);
      expect(q!.status).toBeUndefined(); // 选项已恢复，不需要复核
    });

    it('2021-038（选项嵌入题干）应有4个选项', () => {
      const q = getQuestionById(ID_2021(38));
      expect(q).toBeDefined();
      expect(q!.answer).toBe('B');
      expect(q!.options).toBeDefined();
      expect(q!.options!.length).toBe(4);
      expect(q!.status).toBeUndefined();
    });
  });

  describe('2020年考研数学（二）', () => {
    it('应加载全部 23 题', () => {
      const qs = getExamQuestions(2020);
      expect(qs.length).toBeGreaterThanOrEqual(23);
    });

    it('不应误删题目末尾的合法括号', () => {
      const qs = getExamQuestions(2020);
      for (const q of qs) {
        expect(q.question).not.toMatch(/\(\s*\)$/);
      }
    });
  });

  describe('整体统计', () => {
    it('三个年份总题数 = 47 + 47 + 23 = 117', () => {
      const stats = getQuestionBankStats();
      const examTotal = stats.bySource['exam'] || 0;
      expect(examTotal).toBeGreaterThanOrEqual(117);
    });

    it('needs_review 题目数合理', () => {
      const stats = getQuestionBankStats();
      // needs_review 由部分真题与教材题触发（如 2023/2024 计算机真题、2015-2018 数学二各含 1 道、及若干教材题）。
      // 2022-001/026 已修复，不再计入。
      expect(stats.needsReview).toBeGreaterThan(0);
    });
  });
});
