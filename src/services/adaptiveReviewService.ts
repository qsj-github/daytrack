/**
 * 自适应复习调度服务——统一入口
 *
 * 所有答题后的 SM-2 更新均通过本服务计算，避免在多个 store 中重复实现逻辑。
 * 链路：qFactor → SM-2 quality → calculateNextReview → adjustInterval → 最终 nextReviewAt
 *
 * 纯函数部分：computeAdaptiveReview — 给定上下文返回完整的 SM-2 结果。
 * DB辅助部分：loadPriorSM2 / loadNodeStats — 从 IndexedDB 加载计算所需历史。
 */
import type { PracticeRecord, ErrorGeneCategory, SM2Quality, AnswerBehaviorSignals } from '@/types';
import { calculateQFactors, type QFactorBreakdown } from './qFactorService';
import { adjustInterval, type IntervalResult } from './intervalService';
import { calculateNextReview, type SM2Progress } from './sm2Service';
import { Q_FACTOR_CONFIG } from '@/config/adaptiveLearningConfig';
import { db } from '@/lib/db';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AdaptiveReviewContext {
  questionId: string;
  isCorrect: boolean;
  userAnswer: string;
  correctAnswer: string;
  nodeId?: string;
  subject: string;
  /** 该题目的已有 SM-2 进度（从最近一条 practiceRecord 构造），首次为 null */
  priorSM2: SM2Progress | null;
  /** 答题行为信号，可选 */
  signals?: AnswerBehaviorSignals;
  /** 已诊断的错因（答错时使用），首次答题可能还没有 */
  errorGene?: ErrorGeneCategory;
  /** 距考试天数，-1 表示未设置 */
  examDday: number;
  /** 该知识点（nodeId）已有的连续答对数 */
  consecutiveCorrectOnNode: number;
  /** 该知识点历史总答题数 */
  totalHistoryOnNode: number;
  /** 当前时间戳 */
  now: number;
}

export interface AdaptiveReviewResult {
  sm2: SM2Progress;
  qFinal: number;
  qBreakdown: QFactorBreakdown;
  intervalResult: IntervalResult;
  /** 写入 PracticeRecord 的字段集合 */
  recordFields: {
    sm2EfFactor: number;
    sm2Interval: number;
    sm2Repetitions: number;
    sm2LastQuality: SM2Quality;
    nextReviewAt: number;
    qFactorBreakdown: {
      base: number;
      speed: number;
      stability: number;
      confidence: number;
      errorPenalty: number;
      dDayBonus: number;
      qFinal: number;
    };
    intervalBase: number;
    intervalFinal: number;
    urgencyMultiplier: number;
    errorCompression: number;
  };
}

function clamp(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function toQuality(q: number): SM2Quality {
  const rounded = Math.round(q);
  return clamp(rounded, 0, 5) as SM2Quality;
}

function getExamDday(): number {
  try {
    const raw = localStorage.getItem('daytrack-auth');
    if (raw) {
      // zustand persist 格式：{ state: { currentUser: { profile: { examDate } } }, version }
      const parsed = JSON.parse(raw);
      const examDate = parsed?.state?.currentUser?.profile?.examDate;
      let examTs: number | null = null;
      if (typeof examDate === 'number') {
        examTs = examDate;
      } else if (typeof examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
        // 按本地时区解析 YYYY-MM-DD（new Date('YYYY-MM-DD') 会按 UTC，跨时区会差一天）
        const [y, m, d] = examDate.split('-').map(Number);
        if (y !== undefined && m !== undefined && d !== undefined) {
          examTs = new Date(y, m - 1, d).getTime();
        }
      }
      if (examTs != null && Number.isFinite(examTs)) {
        const diff = examTs - Date.now();
        return Math.ceil(diff / DAY_MS);
      }
    }
  } catch { /* ignore */ }
  return -1;
}

/**
 * 纯函数：根据答题上下文计算自适应复习调度结果。
 * 不做任何 IO，适合单元测试。
 */
export function computeAdaptiveReview(ctx: AdaptiveReviewContext): AdaptiveReviewResult {
  const {
    questionId, isCorrect, correctAnswer, signals, errorGene,
    examDday, consecutiveCorrectOnNode, totalHistoryOnNode, now, priorSM2,
  } = ctx;

  const isColdStart = totalHistoryOnNode < Q_FACTOR_CONFIG.COLD_START_RECORD_THRESHOLD;

  const qResult = calculateQFactors({
    isCorrect,
    responseTimeMs: signals?.responseTimeMs ?? 30_000,
    optionChangeCount: signals?.optionChangeCount ?? 0,
    firstOption: signals?.firstOption,
    correctAnswer,
    errorGene,
    consecutiveCorrectOnNode,
    examDday,
    isColdStart,
  });

  const quality = toQuality(qResult.qFinal);

  const sm2Base = calculateNextReview(priorSM2, questionId, quality);

  const intervalResult = adjustInterval({
    sm2IntervalDays: sm2Base.interval,
    isCorrect,
    examDday,
    errorGene: isCorrect ? undefined : errorGene,
    isColdStart,
  });

  const finalNextReviewAt = now + intervalResult.finalIntervalDays * DAY_MS;

  const sm2: SM2Progress = {
    ...sm2Base,
    interval: intervalResult.finalIntervalDays,
    nextReviewAt: finalNextReviewAt,
    lastReviewAt: now,
    lastQuality: quality,
  };

  return {
    sm2,
    qFinal: qResult.qFinal,
    qBreakdown: qResult.breakdown,
    intervalResult,
    recordFields: {
      sm2EfFactor: sm2.efFactor,
      sm2Interval: sm2.interval,
      sm2Repetitions: sm2.repetitions,
      sm2LastQuality: sm2.lastQuality,
      nextReviewAt: sm2.nextReviewAt,
      qFactorBreakdown: {
        base: qResult.breakdown.base,
        speed: qResult.breakdown.speedBonus,
        stability: qResult.breakdown.stabilityBonus,
        confidence: qResult.breakdown.confidenceBonus,
        errorPenalty: qResult.breakdown.errorPenalty,
        dDayBonus: qResult.breakdown.dDayBonus,
        qFinal: qResult.qFinal,
      },
      intervalBase: intervalResult.baseInterval,
      intervalFinal: intervalResult.finalIntervalDays,
      urgencyMultiplier: intervalResult.urgencyMultiplier,
      errorCompression: intervalResult.errorCompression,
    },
  };
}

/**
 * 便捷函数：从 localStorage 读取考期设置并计算 dday。
 */
export function getCurrentExamDday(): number {
  return getExamDday();
}

interface PriorSM2Result {
  priorSM2: SM2Progress | null;
  priorRecord: PracticeRecord | null;
}

/**
 * 从 DB 加载某题目最近的 SM-2 进度。
 * 用于答题/复习/评分时构建 priorSM2 参数。
 */
export async function loadPriorSM2(userId: string, questionId: string): Promise<PriorSM2Result> {
  const list = await db.practiceRecords
    .where('questionId').equals(questionId)
    .and(r => r.userId === userId && r.sm2EfFactor != null)
    .toArray();
  list.sort((a, b) => (a.answeredAt ?? 0) - (b.answeredAt ?? 0));
  const priorRecord = list.length > 0 ? list[list.length - 1] : null;

  if (!priorRecord?.sm2EfFactor) {
    return { priorSM2: null, priorRecord: null };
  }

  return {
    priorSM2: {
      questionId,
      efFactor: priorRecord.sm2EfFactor,
      interval: priorRecord.sm2Interval ?? 1,
      repetitions: priorRecord.sm2Repetitions ?? 0,
      nextReviewAt: priorRecord.nextReviewAt ?? Date.now(),
      lastReviewAt: priorRecord.lastReviewedAt ?? priorRecord.answeredAt,
      lastQuality: (priorRecord.sm2LastQuality ?? 3) as SM2Quality,
    },
    priorRecord,
  };
}

interface NodeStats {
  consecutiveCorrectOnNode: number;
  totalHistoryOnNode: number;
}

/**
 * 从 DB 计算某知识点（nodeId）的连续答对数与总历史数。
 * 读取最近 STABILITY_MAX_STREAK+2 条记录以计算连续正确。
 */
export async function loadNodeStats(userId: string, nodeId?: string): Promise<NodeStats> {
  if (!nodeId) {
    return { consecutiveCorrectOnNode: 0, totalHistoryOnNode: 0 };
  }
  const STREAK_WINDOW = Q_FACTOR_CONFIG.STABILITY_MAX_STREAK + 2;
  const list = await db.practiceRecords
    .where('userId').equals(userId)
    .and(r => r.nodeId === nodeId)
    .toArray();
  list.sort((a, b) => (b.answeredAt ?? 0) - (a.answeredAt ?? 0));

  let consecutiveCorrect = 0;
  for (let i = 0; i < Math.min(list.length, STREAK_WINDOW); i++) {
    const rec = list[i];
    if (!rec) break;
    if (rec.isCorrect) {
      consecutiveCorrect++;
    } else {
      break;
    }
  }

  return {
    consecutiveCorrectOnNode: consecutiveCorrect,
    totalHistoryOnNode: list.length,
  };
}

/**
 * 全流程便捷函数：加载历史 → 计算自适应复习结果。
 * excludeRecordId 用于 AI 评分场景（排除当前待更新的记录本身）。
 */
export async function computeAdaptiveReviewForQuestion(args: {
  userId: string;
  questionId: string;
  isCorrect: boolean;
  userAnswer: string;
  correctAnswer: string;
  nodeId?: string;
  subject: string;
  signals?: AnswerBehaviorSignals;
  errorGene?: ErrorGeneCategory;
  now?: number;
  excludeRecordId?: string;
}): Promise<AdaptiveReviewResult> {
  const { userId, questionId, isCorrect, userAnswer, correctAnswer, nodeId, subject, signals, errorGene, excludeRecordId } = args;
  const now = args.now ?? Date.now();

  const { priorSM2 } = await loadPriorSM2Filtered(userId, questionId, excludeRecordId);
  const { consecutiveCorrectOnNode, totalHistoryOnNode } = await loadNodeStats(userId, nodeId);
  const examDday = getCurrentExamDday();

  return computeAdaptiveReview({
    questionId,
    isCorrect,
    userAnswer,
    correctAnswer,
    nodeId,
    subject,
    priorSM2,
    signals,
    errorGene,
    examDday,
    consecutiveCorrectOnNode,
    totalHistoryOnNode,
    now,
  });
}

async function loadPriorSM2Filtered(userId: string, questionId: string, excludeRecordId?: string): Promise<PriorSM2Result> {
  let list = await db.practiceRecords
    .where('questionId').equals(questionId)
    .and(r => r.userId === userId && r.sm2EfFactor != null)
    .toArray();
  if (excludeRecordId) {
    list = list.filter(r => r.id !== excludeRecordId);
  }
  list.sort((a, b) => (a.answeredAt ?? 0) - (b.answeredAt ?? 0));
  const priorRecord = list.length > 0 ? list[list.length - 1] : null;

  if (!priorRecord?.sm2EfFactor) {
    return { priorSM2: null, priorRecord: null };
  }

  return {
    priorSM2: {
      questionId,
      efFactor: priorRecord.sm2EfFactor,
      interval: priorRecord.sm2Interval ?? 1,
      repetitions: priorRecord.sm2Repetitions ?? 0,
      nextReviewAt: priorRecord.nextReviewAt ?? Date.now(),
      lastReviewAt: priorRecord.lastReviewedAt ?? priorRecord.answeredAt,
      lastQuality: (priorRecord.sm2LastQuality ?? 3) as SM2Quality,
    },
    priorRecord,
  };
}
