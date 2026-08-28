/**
 * 模拟考试增强服务
 * 按薄弱点选题、组卷策略、考试结果深度分析
 */
import { db } from '@/lib/db';
import { getTextbookQuestions } from '@/data/questions';
import { checkAnswer, isChoiceLike } from '@/utils/answerCheck';
import { shuffle } from '@/utils/array';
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
  /** 题源：静态题库 / AI 生成 / 混合，默认 'static' */
  questionSource?: 'static' | 'ai' | 'mixed';
  /** mixed 模式下 AI 题占比，默认 0.3 */
  aiQuestionRatio?: number;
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
    questionSource = 'static',
    aiQuestionRatio = 0.3,
  } = config;

  // ---------- AI 题源模式：全部从 AI 题库取题 ----------
  if (questionSource === 'ai') {
    return selectAiQuestions(subject, chapters, totalQuestions, difficulty);
  }

  // ---------- 获取用户历史记录（static / mixed 共用） ----------
  const records = await db.practiceRecords
    .where('userId').equals(userId)
    .filter(r => r.subject === subject)
    .toArray();

  const attemptedIds = new Set(records.map(r => r.questionId));
  const wrongIds = new Set(records.filter(r => !r.isCorrect).map(r => r.questionId));

  // 计算章节薄弱度
  const chapterWeakness = calcChapterWeakness(records);

  // ---------- 静态题库候选池 ----------
  let staticPool = chapters.length > 0
    ? chapters.flatMap(ch => getTextbookQuestions(subject, ch))
    : getTextbookQuestions(subject);

  // 题型过滤：模考只考客观题（简答/翻译/写作无 AI 评分入口，会污染模考分数）
  staticPool = staticPool.filter(isChoiceLike);

  // 难度过滤（静态池）
  if (difficulty !== 'mixed' && staticPool.length > 0) {
    const filtered = staticPool.filter(q => q.difficulty === difficulty);
    if (filtered.length >= totalQuestions * 0.5) {
      staticPool = filtered;
    }
  }

  // ---------- mixed 模式：先取 AI 题，再用静态题补足 ----------
  if (questionSource === 'mixed') {
    const aiCount = Math.floor(totalQuestions * aiQuestionRatio);
    const aiQuestions = selectAiQuestions(subject, chapters, aiCount, difficulty);
    const aiIds = new Set(aiQuestions.map(q => q.id));
    const remaining = totalQuestions - aiQuestions.length;

    if (remaining <= 0) {
      return shuffle(aiQuestions).slice(0, totalQuestions);
    }

    // 用静态题策略补足剩余
    const staticSelected = selectStaticQuestions(
      staticPool, remaining, weaknessRatio, newQuestionRatio,
      chapterWeakness, attemptedIds, wrongIds, aiIds,
    );

    return shuffle([...aiQuestions, ...staticSelected]).slice(0, totalQuestions);
  }

  // ---------- static 模式：原有逻辑 ----------
  if (staticPool.length === 0) return [];

  const selected = selectStaticQuestions(
    staticPool, totalQuestions, weaknessRatio, newQuestionRatio,
    chapterWeakness, attemptedIds, wrongIds, new Set<string>(),
  );

  return shuffle(selected).slice(0, totalQuestions);
}

// ==================== 内部选题逻辑 ====================

/**
 * 从静态题库按策略选题（薄弱、新题、错题、补足）
 * 导出供单元测试直接验证选题配比逻辑
 */
export function selectStaticQuestions(
  pool: PracticeQuestion[],
  count: number,
  weaknessRatio: number,
  newQuestionRatio: number,
  chapterWeakness: { chapter: string; score: number }[],
  attemptedIds: Set<string>,
  wrongIds: Set<string>,
  excludeIds: Set<string>,
): PracticeQuestion[] {
  const selected: PracticeQuestion[] = [];
  const selectedIds = new Set<string>(excludeIds);

  // 1. 薄弱章节题目 (weaknessRatio)
  const weakCount = Math.floor(count * weaknessRatio);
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
  const newCount = Math.floor(count * newQuestionRatio);
  const newQuestions = pool.filter(q => !attemptedIds.has(q.id) && !selectedIds.has(q.id));
  const shuffledNew = shuffle(newQuestions);
  // 用独立计数器控制新题数量：不能用 selectedIds.size 与 selected.length 比较，
  // 二者之差恒等于初始 excludeIds.size（循环不变量），条件不随已选新题数变化
  let newSelected = 0;
  for (const q of shuffledNew) {
    if (newSelected >= newCount) break;
    selected.push(q);
    selectedIds.add(q.id);
    newSelected++;
  }

  // 3. 错题重练（优先选之前做错的）
  const retryQuestions = pool.filter(q => wrongIds.has(q.id) && !selectedIds.has(q.id));
  const shuffledRetry = shuffle(retryQuestions);
  for (const q of shuffledRetry) {
    if (selected.length >= count) break;
    selected.push(q);
    selectedIds.add(q.id);
  }

  // 4. 补足剩余（随机）
  const remaining = pool.filter(q => !selectedIds.has(q.id));
  const shuffledRemaining = shuffle(remaining);
  for (const q of shuffledRemaining) {
    if (selected.length >= count) break;
    selected.push(q);
    selectedIds.add(q.id);
  }

  return selected;
}

/**
 * 从 AI 题库（localStorage）取题并转为 PracticeQuestion
 */
function selectAiQuestions(
  subject: string,
  chapters: string[],
  count: number,
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed',
): PracticeQuestion[] {
  const aiPool = getSavedAiQuestions(subject, chapters);
  if (aiPool.length === 0) return [];

  let filtered = aiPool;
  if (difficulty !== 'mixed') {
    const diffFiltered = aiPool.filter(q => q.difficulty === difficulty);
    if (diffFiltered.length >= count * 0.5) {
      filtered = diffFiltered;
    }
  }

  return shuffle(filtered).slice(0, count);
}

/** localStorage 中 AI 题目的中间格式 */
interface SavedAiQuestion {
  question: string;
  options?: string[];
  answer: string;
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
  knowledgePoint: string;
}

/** 校验 localStorage 中的 AI 题目结构：question/answer 必须是非空字符串 */
function isValidSavedAiQuestion(q: unknown): q is SavedAiQuestion {
  if (!q || typeof q !== 'object') return false;
  const rec = q as Record<string, unknown>;
  return typeof rec.question === 'string' && rec.question.trim() !== ''
    && typeof rec.answer === 'string' && rec.answer.trim() !== '';
}

/**
 * 从 localStorage 读取用户保存的 AI 生成题目
 */
function getSavedAiQuestions(subject: string, chapters: string[]): PracticeQuestion[] {
  try {
    const raw = localStorage.getItem('ai-gen-saved-questions');
    if (!raw) return [];
    const saved: unknown = JSON.parse(raw);
    if (!Array.isArray(saved)) return [];

    // 剔除畸形条目：单条坏数据（null/缺字段）不应让整个题池解析失败变空
    const valid = saved.filter(isValidSavedAiQuestion);

    // AI 题目在保存时无 subject/chapter 元数据，全部视为匹配
    // 若指定了 chapters 则按 knowledgePoint 关联匹配
    const filtered = chapters.length > 0
      ? valid.filter(q =>
          chapters.some(ch =>
            q.knowledgePoint?.includes(ch) || ch.includes(q.knowledgePoint || ''),
          ),
        )
      : valid;

    return filtered.map(q => aiToPracticeQuestion(q, subject, chapters[0] || '综合'));
  } catch {
    return [];
  }
}

/**
 * 将 localStorage 中的 SavedAiQuestion 转为 PracticeQuestion
 */
function aiToPracticeQuestion(q: SavedAiQuestion, subject: string, chapter: string): PracticeQuestion {
  return {
    id: `ai-gen-${q.question.slice(0, 32)}-${q.answer}`,
    type: 'choice',
    question: q.question,
    options: q.options,
    answer: q.answer,
    explanation: q.explanation,
    source: 'ai',
    sourceLabel: 'AI 生成',
    subject,
    chapter: q.knowledgePoint || chapter,
    difficulty: q.difficulty,
  };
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
    let chStats = chapterMap.get(ch);
    if (!chStats) {
      chStats = { total: 0, correct: 0 };
      chapterMap.set(ch, chStats);
    }
    chStats.total++;
    if (isCorrect) chStats.correct++;

    // 难度统计
    const diff = q.difficulty;
    let diffStats = diffMap.get(diff);
    if (!diffStats) {
      diffStats = { total: 0, correct: 0 };
      diffMap.set(diff, diffStats);
    }
    diffStats.total++;
    if (isCorrect) diffStats.correct++;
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
    let stats = map.get(ch);
    if (!stats) {
      stats = { total: 0, correct: 0 };
      map.set(ch, stats);
    }
    stats.total++;
    if (r.isCorrect) stats.correct++;
  }
  return [...map.entries()].map(([chapter, data]) => ({
    chapter,
    score: data.total > 0 ? (data.correct / data.total) * 100 : 0,
  }));
}

