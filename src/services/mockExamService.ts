/**
 * 模拟考试增强服务
 * 按薄弱点选题、组卷策略、考试结果深度分析
 */
import { db } from '@/lib/db';
import { getTextbookQuestions } from '@/data/questions';
import { checkAnswer } from '@/utils/answerCheck';
import type { PracticeQuestion, PracticeRecord } from '@/types';

// ==================== 类型 ====================

export interface ExamConfig {
  subject: string;
  totalQuestions: number;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  /** 0-1，从薄弱章节选题的比例 */
  weaknessRatio?: number;
  /** 0-1，新题比例（未做过的题） */
  newQuestionRatio?: number;
  /** 指定章节，空则全科目 */
  chapters?: string[];
  /** 时间限制（分钟），0=不限时 */
  timeLimit?: number;
}

export interface ExamResult {
  totalQuestions: number;
  answered: number;
  correct: number;
  accuracy: number;
  score: number;             // 百分制
  duration: number;          // 用时（毫秒）
  chapterBreakdown: ChapterResult[];
  difficultyBreakdown: DifficultyResult[];
  weakPoints: string[];      // 薄弱知识点
  strongPoints: string[];    // 强项
  suggestedReview: string[]; // 建议复习的章节
}

export interface ChapterResult {
  chapter: string;
  total: number;
  correct: number;
  accuracy: number;
}

export interface DifficultyResult {
  difficulty: string;
  total: number;
  correct: number;
  accuracy: number;
}

// ==================== 组卷策略 ====================

/**
 * 按配置生成模拟试卷
 */
export async function generateExamPaper(
  userId: string,
  config: ExamConfig,
): Promise<PracticeQuestion[]> {
  const {
    subject,
    totalQuestions,
    difficulty = 'mixed',
    weaknessRatio = 0.3,
    newQuestionRatio = 0.2,
    chapters = [],
  } = config;

  // 获取用户历史记录
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .filter(r => r.subject === subject)
    .toArray();

  const attemptedIds = new Set(records.map(r => r.questionId));
  const wrongIds = new Set(records.filter(r => !r.isCorrect).map(r => r.questionId));

  // 计算章节薄弱度
  const chapterWeakness = calcChapterWeakness(records);

  // 候选题目池
  let pool = chapters.length > 0
    ? chapters.flatMap(ch => getTextbookQuestions(subject, ch))
    : getTextbookQuestions(subject);

  if (pool.length === 0) return [];

  // 难度过滤
  if (difficulty !== 'mixed') {
    const filtered = pool.filter(q => q.difficulty === difficulty);
    if (filtered.length >= totalQuestions * 0.5) {
      pool = filtered;
    }
  }

  // 分组选题
  const selected: PracticeQuestion[] = [];
  const selectedIds = new Set<string>();

  // 1. 薄弱章节题目 (weaknessRatio)
  const weakCount = Math.floor(totalQuestions * weaknessRatio);
  const weakChapters = chapterWeakness
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map(c => c.chapter);

  for (const ch of weakChapters) {
    if (selected.length >= weakCount) break;
    const chQuestions = pool.filter(q => q.chapter === ch && !selectedIds.has(q.id));
    const shuffled = shuffle(chQuestions);
    for (const q of shuffled) {
      if (selected.length >= weakCount) break;
      selected.push(q);
      selectedIds.add(q.id);
    }
  }

  // 2. 新题 (newQuestionRatio)
  const newCount = Math.floor(totalQuestions * newQuestionRatio);
  const newQuestions = pool.filter(q => !attemptedIds.has(q.id) && !selectedIds.has(q.id));
  const shuffledNew = shuffle(newQuestions);
  for (const q of shuffledNew) {
    if (selectedIds.size >= selected.length + newCount) break;
    selected.push(q);
    selectedIds.add(q.id);
  }

  // 3. 错题重练（优先选之前做错的）
  const retryQuestions = pool.filter(q => wrongIds.has(q.id) && !selectedIds.has(q.id));
  const shuffledRetry = shuffle(retryQuestions);
  for (const q of shuffledRetry) {
    if (selected.length >= totalQuestions) break;
    selected.push(q);
    selectedIds.add(q.id);
  }

  // 4. 补足剩余（随机）
  const remaining = pool.filter(q => !selectedIds.has(q.id));
  const shuffledRemaining = shuffle(remaining);
  for (const q of shuffledRemaining) {
    if (selected.length >= totalQuestions) break;
    selected.push(q);
    selectedIds.add(q.id);
  }

  return shuffle(selected).slice(0, totalQuestions);
}

// ==================== 考试结果分析 ====================

/**
 * 分析考试结果
 */
export function analyzeExamResult(
  questions: PracticeQuestion[],
  answers: Record<string, string>,
  startTime: number,
  endTime: number,
): ExamResult {
  const totalQuestions = questions.length;
  let correct = 0;
  let answered = 0;

  const chapterMap = new Map<string, { total: number; correct: number }>();
  const diffMap = new Map<string, { total: number; correct: number }>();

  for (const q of questions) {
    const userAnswer = answers[q.id];
    const isCorrect = userAnswer ? checkAnswer(userAnswer, q) : false;

    if (userAnswer) {
      answered++;
      if (isCorrect) correct++;
    }

    // 章节统计
    const ch = q.chapter || '未分类';
    if (!chapterMap.has(ch)) chapterMap.set(ch, { total: 0, correct: 0 });
    chapterMap.get(ch)!.total++;
    if (isCorrect) chapterMap.get(ch)!.correct++;

    // 难度统计
    const diff = q.difficulty;
    if (!diffMap.has(diff)) diffMap.set(diff, { total: 0, correct: 0 });
    diffMap.get(diff)!.total++;
    if (isCorrect) diffMap.get(diff)!.correct++;
  }

  const accuracy = totalQuestions > 0 ? correct / totalQuestions : 0;
  const score = Math.round(accuracy * 100);
  const duration = endTime - startTime;

  // 章节分析
  const chapterBreakdown: ChapterResult[] = [...chapterMap.entries()].map(
    ([chapter, data]) => ({
      chapter,
      total: data.total,
      correct: data.correct,
      accuracy: data.total > 0 ? data.correct / data.total : 0,
    })
  );

  // 难度分析
  const difficultyBreakdown: DifficultyResult[] = [...diffMap.entries()].map(
    ([difficulty, data]) => ({
      difficulty,
      total: data.total,
      correct: data.correct,
      accuracy: data.total > 0 ? data.correct / data.total : 0,
    })
  );

  // 薄弱/强项
  const weakPoints = chapterBreakdown
    .filter(c => c.accuracy < 0.6)
    .sort((a, b) => a.accuracy - b.accuracy)
    .map(c => c.chapter);

  const strongPoints = chapterBreakdown
    .filter(c => c.accuracy >= 0.8)
    .sort((a, b) => b.accuracy - a.accuracy)
    .map(c => c.chapter);

  const suggestedReview = chapterBreakdown
    .filter(c => c.accuracy < 0.7)
    .sort((a, b) => a.accuracy - b.accuracy)
    .map(c => c.chapter);

  return {
    totalQuestions,
    answered,
    correct,
    accuracy,
    score,
    duration,
    chapterBreakdown,
    difficultyBreakdown,
    weakPoints,
    strongPoints,
    suggestedReview,
  };
}

// ==================== 内部工具 ====================

function calcChapterWeakness(records: PracticeRecord[]) {
  const map = new Map<string, { total: number; correct: number }>();
  for (const r of records) {
    const ch = r.chapter || '未分类';
    if (!map.has(ch)) map.set(ch, { total: 0, correct: 0 });
    map.get(ch)!.total++;
    if (r.isCorrect) map.get(ch)!.correct++;
  }
  return [...map.entries()].map(([chapter, data]) => ({
    chapter,
    score: data.total > 0 ? (data.correct / data.total) * 100 : 0,
  }));
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
