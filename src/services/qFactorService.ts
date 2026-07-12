/**
 * 多因子q值计算服务（C模块核心）
 *
 * 将答题行为、错因诊断、考期状态6因子加权融合为 SM-2 兼容的 q 值。
 * 纯函数实现，无副作用，所有阈值从 Q_FACTOR_CONFIG 读取。
 *
 * 公式: q = clamp(base + speedBonus + stabilityBonus + confidenceBonus - errorPenalty + dDayBonus, Q_MIN, Q_MAX)
 */
import type { ErrorGeneCategory } from '@/types';
import { Q_FACTOR_CONFIG } from '@/config/adaptiveLearningConfig';

export interface QFactorInput {
  isCorrect: boolean;
  responseTimeMs: number;
  optionChangeCount: number;
  firstOption?: string;
  correctAnswer: string;
  errorGene?: ErrorGeneCategory;
  consecutiveCorrectOnNode: number;
  examDday: number;
  isColdStart: boolean;
}

export interface QFactorBreakdown {
  base: number;
  speedBonus: number;
  stabilityBonus: number;
  confidenceBonus: number;
  errorPenalty: number;
  dDayBonus: number;
  qBeforeClamp: number;
}

export interface QFactorResult {
  qFinal: number;
  breakdown: QFactorBreakdown;
}

function clamp(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function safeNumber(v: number | undefined | null, fallback: number): number {
  if (v === undefined || v === null || Number.isNaN(v)) return fallback;
  return v;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function calculateQFactors(input: QFactorInput): QFactorResult {
  const cfg = Q_FACTOR_CONFIG;

  const isCorrect = !!input.isCorrect;

  const cleanedResponseTime = clamp(
    safeNumber(input.responseTimeMs, cfg.RESPONSE_TIME_MAX_MS),
    cfg.RESPONSE_TIME_MIN_MS,
    cfg.RESPONSE_TIME_MAX_MS,
  );

  const cleanedStreak = clamp(
    safeNumber(input.consecutiveCorrectOnNode, 0),
    0,
    cfg.STABILITY_MAX_STREAK,
  );

  const rawDday = safeNumber(input.examDday, -1);
  const cleanedDday = rawDday < -1 ? -1 : rawDday;

  const base = isCorrect ? cfg.CORRECT_BASE_SCORE : cfg.INCORRECT_BASE_SCORE;

  let speedBonus = 0;
  let stabilityBonus = 0;
  let confidenceBonus = 0;
  let dDayBonus = 0;
  let errorPenalty = 0;

  if (isCorrect) {
    const speedRatio = 1 - cleanedResponseTime / cfg.SPEED_THRESHOLD_MS;
    speedBonus = Math.max(0, speedRatio) * cfg.SPEED_BONUS_MAX;

    stabilityBonus = (cleanedStreak / cfg.STABILITY_MAX_STREAK) * cfg.STABILITY_BONUS_MAX;

    const isConfident = input.optionChangeCount === 0
      && input.firstOption !== undefined
      && input.firstOption === input.correctAnswer;
    confidenceBonus = isConfident ? cfg.CONFIDENCE_BONUS : 0;

    if (cleanedDday >= 0 && cleanedDday < cfg.DDAY_THRESHOLD_DAYS) {
      dDayBonus = (1 - cleanedDday / cfg.DDAY_THRESHOLD_DAYS) * cfg.DDAY_BONUS_MAX;
    } else {
      dDayBonus = 0;
    }
  } else {
    if (input.isColdStart || !input.errorGene) {
      errorPenalty = cfg.ERROR_PENALTY.unknown;
    } else {
      const penalty = cfg.ERROR_PENALTY[input.errorGene];
      errorPenalty = penalty ?? cfg.ERROR_PENALTY.unknown;
    }
  }

  const qBeforeClamp = base + speedBonus + stabilityBonus + confidenceBonus - errorPenalty + dDayBonus;
  const qFinal = clamp(round1(qBeforeClamp), cfg.Q_MIN, cfg.Q_MAX);

  return {
    qFinal,
    breakdown: {
      base,
      speedBonus: round1(speedBonus * 1000) / 1000,
      stabilityBonus: round1(stabilityBonus * 1000) / 1000,
      confidenceBonus,
      errorPenalty,
      dDayBonus: round1(dDayBonus * 1000) / 1000,
      qBeforeClamp: round1(qBeforeClamp * 100) / 100,
    },
  };
}
