import type { PracticeQuestion } from '@/types';

/** 标准化答案：去空格、转大写 */
export function normalizeAnswer(ans: string): string {
  return ans.replace(/\s+/g, '').toUpperCase();
}

/** 单选题判对 */
export function checkSingleChoice(userAnswer: string, correctAnswer: string): boolean {
  return normalizeAnswer(userAnswer) === normalizeAnswer(correctAnswer);
}

/** 多选题判对（答案逗号分隔，顺序无关） */
export function checkMultiChoice(userAnswer: string, correctAnswer: string): boolean {
  const user = new Set(userAnswer.split(',').map(s => normalizeAnswer(s)).filter(Boolean));
  const correct = new Set(correctAnswer.split(',').map(s => normalizeAnswer(s)).filter(Boolean));
  if (user.size !== correct.size) return false;
  for (const u of user) {
    if (!correct.has(u)) return false;
  }
  return true;
}

/** 判断是否多选题 */
export function isMultiChoice(q: PracticeQuestion): boolean {
  return q.type === 'multi-choice' || (!!q.answer && q.answer.includes(','));
}

/** 判断是否选择题类（走字符串比较判分） */
export function isChoiceLike(q: PracticeQuestion): boolean {
  return ['choice', 'multi-choice', 'judgment', 'fill-blank', 'match'].includes(q.type);
}

/** 统一判题入口 */
export function checkAnswer(userAnswer: string, question: PracticeQuestion): boolean {
  if (isMultiChoice(question)) return checkMultiChoice(userAnswer, question.answer);
  if (isChoiceLike(question)) return checkSingleChoice(userAnswer, question.answer);
  // 简答题（essay/short-answer/translation/writing 等）：提交时暂为 false，
  // 等 AI 评分后由 useScoringStore 根据 scoreRate 覆盖 isCorrect
  return false;
}
