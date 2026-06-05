/**
 * SM-2 间隔重复算法服务
 *
 * 核心公式：
 *   EF' = EF + (0.1 - (5-q) * (0.08 + (5-q) * 0.02))
 *   interval(1) = 1, interval(2) = 6, interval(n) = interval(n-1) * EF
 *   quality < 3 → 重置 repetitions，interval = 1
 */
import type { SM2Quality, SM2Progress } from '@/types';
import { db } from '@/lib/db';

const INITIAL_EF = 2.5;
const MIN_EF = 1.3;
const INITIAL_INTERVALS = [1, 6]; // 前两次固定间隔

/**
 * 计算下次 EF 因子
 */
export function calculateEF(ef: number, q: SM2Quality): number {
  const newEF = ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  return Math.max(MIN_EF, parseFloat(newEF.toFixed(2)));
}

/**
 * 计算下次间隔天数
 * quality < 3 → 重置为 1
 * quality >= 3 → 使用 SM-2 公式
 */
export function calculateInterval(repetitions: number, ef: number, q: SM2Quality): number {
  if (q < 3) return 1;
  if (repetitions <= 1) return INITIAL_INTERVALS[repetitions - 1] ?? 1;
  if (repetitions === 2) return INITIAL_INTERVALS[1];
  return Math.round((repetitions === 1 ? 1 : INITIAL_INTERVALS[repetitions - 1] ?? INITIAL_INTERVALS[INITIAL_INTERVALS.length - 1]) * ef);
  // 实际上用简化的公式：
  // n=1 → 1天, n=2 → 6天, n>=3 → prev * EF
}

/**
 * 计算简化版间隔（更实用的实现）
 */
export function calcInterval(repetitions: number, ef: number, q: SM2Quality): number {
  if (q < 3) return 1;
  if (repetitions === 0) return 1;
  if (repetitions === 1) return 6;
  // 从第3次开始，每次 = 上次间隔 * EF
  // 需要递推：interval(n) = interval(n-1) * EF
  // 但我们只存 repetitions 和 ef，所以需要近似
  // interval(n) ≈ 6 * EF^(n-2) for n >= 2
  return Math.round(6 * Math.pow(ef, repetitions - 2));
}

/**
 * SM-2 核心算法：根据答题质量更新进度
 *
 * @param current 当前 SM-2 进度（首次传 null）
 * @param questionId 题目 ID
 * @param quality 答题质量 0-5
 * @returns 更新后的 SM-2 进度
 */
export function calculateNextReview(
  current: SM2Progress | null,
  questionId: string,
  quality: SM2Quality,
): SM2Progress {
  const now = Date.now();

  if (!current) {
    // 首次作答
    const ef = calculateEF(INITIAL_EF, quality);
    const reps = quality >= 3 ? 1 : 0;
    const interval = quality >= 3 ? 1 : 1; // 首次间隔 1 天
    return {
      questionId,
      efFactor: ef,
      interval,
      repetitions: reps,
      nextReviewAt: now + interval * 24 * 60 * 60 * 1000,
      lastReviewAt: now,
      lastQuality: quality,
    };
  }

  const newEF = calculateEF(current.efFactor, quality);
  let newReps: number;
  let newInterval: number;

  if (quality < 3) {
    // 答错/模糊 → 重置
    newReps = 0;
    newInterval = 1;
  } else {
    newReps = current.repetitions + 1;
    if (newReps === 1) {
      newInterval = 1;
    } else if (newReps === 2) {
      newInterval = 6;
    } else {
      newInterval = Math.round(current.interval * newEF);
    }
  }

  return {
    questionId,
    efFactor: newEF,
    interval: newInterval,
    repetitions: newReps,
    nextReviewAt: now + newInterval * 24 * 60 * 60 * 1000,
    lastReviewAt: now,
    lastQuality: quality,
  };
}

/**
 * 将 isCorrect + 答题速度映射为 SM2Quality (0-5)
 *
 * - 正确 + 快速 → 5（完美回忆）
 * - 正确 + 正常 → 4（正确回忆）
 * - 正确 + 慢   → 3（勉强回忆）
 * - 错误 + 接近  → 2（严重错误但有思路）
 * - 错误 + 完全错 → 1（完全不会）
 * - 错误 + 瞎猜  → 0（完全不会且无思路）
 */
export function mapToQuality(
  isCorrect: boolean,
  _userAnswer: string,
  _correctAnswer: string,
  responseTimeMs?: number,
): SM2Quality {
  if (isCorrect) {
    if (responseTimeMs && responseTimeMs < 10_000) return 5;
    if (responseTimeMs && responseTimeMs < 30_000) return 4;
    return 3;
  }
  // 错误
  if (responseTimeMs && responseTimeMs > 60_000) return 2; // 想了很久还是错了
  return 1;
}

/** 获取指定用户所有 SM-2 进度（从 practiceRecords 中提取） */
export async function getSM2Progress(userId: string): Promise<SM2Progress[]> {
  const records = await db.practiceRecords
    .where('userId')
    .equals(userId)
    .toArray();

  return records
    .filter(r => r.sm2EfFactor !== undefined)
    .map(r => ({
      questionId: r.questionId,
      efFactor: r.sm2EfFactor ?? INITIAL_EF,
      interval: r.sm2Interval ?? 0,
      repetitions: r.sm2Repetitions ?? 0,
      nextReviewAt: r.nextReviewAt ?? 0,
      lastReviewAt: r.lastReviewedAt ?? r.answeredAt,
      lastQuality: (r.sm2LastQuality ?? 3) as SM2Quality,
    }));
}

/** 获取今日待复习题目 */
export async function getDueReviews(userId: string): Promise<SM2Progress[]> {
  const all = await getSM2Progress(userId);
  const now = Date.now();
  return all.filter(p => p.nextReviewAt <= now).sort((a, b) => a.nextReviewAt - b.nextReviewAt);
}

/** SM-2 质量评分标签 */
export const SM2_QUALITY_LABELS: Record<SM2Quality, { label: string; color: string; emoji: string }> = {
  0: { label: '完全不会', color: 'text-red-600', emoji: '😵' },
  1: { label: '完全错误', color: 'text-red-500', emoji: '❌' },
  2: { label: '严重错误', color: 'text-orange-500', emoji: '😰' },
  3: { label: '勉强正确', color: 'text-yellow-500', emoji: '😅' },
  4: { label: '正确回忆', color: 'text-green-500', emoji: '✅' },
  5: { label: '完美回忆', color: 'text-emerald-500', emoji: '🌟' },
};
