/**
 * 模拟考试增强服务
 * 按薄弱点选题、组卷策略、考试结果深度分析
 * 真题整卷仿真模考（408，2009-2025）
 */
import { db } from '@/lib/db';
import { getTextbookQuestions, loadExamQuestionsById } from '@/data/questions';
import {
  getPaperMeta, getQuestionNo, getChoiceSubjectArea, getEssaySubjectArea,
  getEssayMeta, type ExamPaperMeta,
} from '@/data/questions/examPaperMeta';
import { checkAnswer, isChoiceLike } from '@/utils/answerCheck';
import { shuffle } from '@/utils/array';
import type { PracticeQuestion, PracticeRecord, MockExamResult, MockExamQuestionDetail } from '@/types';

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

  // ---------- 获取用户历史记录 ----------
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

  // ---------- 静态题库选题 ----------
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

// ==================== 真题整卷仿真模考 ====================

/** 大题自评及格阈值：自评得分率 ≥ 60% 记 isCorrect（与 AI 评分判定一致） */
export const ESSAY_PASS_THRESHOLD = 0.6;

/**
 * 加载某年 408 真题整卷（按真实题号升序，含大题）
 * 2020 年缺原卷第 40 题（网络单选），返回 46 题属预期行为
 */
export async function generateRealExamPaper(year: number): Promise<PracticeQuestion[]> {
  const meta = getPaperMeta(year);
  if (!meta) throw new Error(`暂不支持 ${year} 年真题整卷模考`);
  const questions = await loadExamQuestionsById(meta.examId);
  if (questions.length === 0) throw new Error(`${year} 年真题数据加载失败`);
  // 只保留单选与大题（剔除 OCR 混入的畸形类型），按真实题号排序还原卷面顺序
  return questions
    .filter(q => isChoiceLike(q) || q.type === 'essay')
    .sort((a, b) => getQuestionNo(a.id) - getQuestionNo(b.id));
}

/** 题目满分：单选 2 分；大题查卷面元数据，缺失时回退 maxScore/10 */
export function getRealExamMaxScore(question: PracticeQuestion, meta: ExamPaperMeta): number {
  if (isChoiceLike(question)) return 2;
  const no = getQuestionNo(question.id);
  return getEssayMeta(meta, no)?.score ?? question.maxScore ?? 10;
}

/**
 * 交卷时构建整卷成绩骨架：单选自动判分，大题待自评（score=0、selfScore=undefined）
 * 只写本地内存态，自评进度由页面逐题回填后统一持久化
 */
export function buildRealExamResult(params: {
  id: string;
  userId: string;
  questions: PracticeQuestion[];
  answers: Record<string, string>;
  meta: ExamPaperMeta;
  startedAt: number;
  finishedAt: number;
}): MockExamResult {
  const { id, userId, questions, answers, meta, startedAt, finishedAt } = params;
  const details: MockExamQuestionDetail[] = [];
  let objectiveScore = 0;

  for (const q of questions) {
    const no = getQuestionNo(q.id);
    const userAnswer = answers[q.id] ?? '';
    if (isChoiceLike(q)) {
      const isCorrect = !!userAnswer && checkAnswer(userAnswer, q);
      const score = isCorrect ? 2 : 0;
      objectiveScore += score;
      details.push({
        questionId: q.id,
        questionNo: no,
        type: 'choice',
        userAnswer,
        correctAnswer: q.answer,
        isCorrect,
        score,
        maxScore: 2,
        subjectArea: getChoiceSubjectArea(no, q.nodeId, meta),
      });
    } else {
      details.push({
        questionId: q.id,
        questionNo: no,
        type: 'essay',
        userAnswer,
        correctAnswer: q.answer,
        isCorrect: null,
        score: 0,
        maxScore: getRealExamMaxScore(q, meta),
        subjectArea: getEssaySubjectArea(no, q.nodeId, meta),
      });
    }
  }

  return {
    id,
    userId,
    year: meta.year,
    examId: meta.examId,
    objectiveScore,
    subjectiveScore: 0,
    totalScore: objectiveScore,
    fullScore: meta.fullScore,
    duration: finishedAt - startedAt,
    startedAt,
    finishedAt,
    selfGradingComplete: false,
    details,
  };
}

/** 大题自评结果回填：返回更新后的明细（自评 ≥60% 记 isCorrect） */
export function applySelfScore(
  detail: MockExamQuestionDetail,
  selfScore: number,
): MockExamQuestionDetail {
  const clamped = Math.max(0, Math.min(detail.maxScore, Math.round(selfScore)));
  return {
    ...detail,
    selfScore: clamped,
    score: clamped,
    isCorrect: detail.maxScore > 0 && clamped / detail.maxScore >= ESSAY_PASS_THRESHOLD,
  };
}

/** 重算合计分（自评进度变化后调用） */
export function recalcScores(result: MockExamResult, selfGradingComplete: boolean): MockExamResult {
  const objectiveScore = result.details
    .filter(d => d.type === 'choice')
    .reduce((s, d) => s + d.score, 0);
  const subjectiveScore = result.details
    .filter(d => d.type === 'essay' && d.selfScore !== undefined)
    .reduce((s, d) => s + (d.selfScore ?? 0), 0);
  return {
    ...result,
    objectiveScore,
    subjectiveScore,
    totalScore: objectiveScore + subjectiveScore,
    selfGradingComplete,
  };
}

/**
 * 找出未自评的大题（selfScore 缺失即未评，0 分也是已评）。
 * "完成自评"前必须以此做漏评守卫：一旦带漏评置 selfGradingComplete=true，
 * 历史页的"继续自评"入口消失，漏评大题的分数将永久丢失。
 */
export function findUngradedEssays(
  essayQuestionIds: string[],
  selfScores: Record<string, number>,
): string[] {
  return essayQuestionIds.filter(id => selfScores[id] === undefined);
}

/** 四科得分汇总（单选为近似归属，大题精确） */
export function getSubjectAreaBreakdown(result: MockExamResult): {
  area: 'ds' | 'co' | 'os' | 'cn';
  score: number;
  maxScore: number;
}[] {
  const areas = ['ds', 'co', 'os', 'cn'] as const;
  return areas.map(area => {
    const rows = result.details.filter(d => d.subjectArea === area);
    return {
      area,
      score: rows.reduce((s, d) => s + d.score, 0),
      maxScore: rows.reduce((s, d) => s + d.maxScore, 0),
    };
  });
}


