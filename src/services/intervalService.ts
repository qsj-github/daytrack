/**
 * 间隔修正服务（C模块）
 *
 * 在 SM-2 原始间隔基础上叠加两重修正：
 * 1. 考期紧迫乘数（距考试越近，复习越密集）
 * 2. 错因压缩系数（掌握越差，复习越密集；粗心类反而轻微延长）
 *
 * 最终间隔 = max(MIN_INTERVAL_DAYS, sm2Interval × urgencyMultiplier × errorCompression)
 *
 * 纯函数实现，所有阈值从 EXAM_URGENCY_CONFIG / ERROR_COMPRESSION_CONFIG 读取。
 */
import type { ErrorGeneCategory } from '@/types';
import { EXAM_URGENCY_CONFIG, ERROR_COMPRESSION_CONFIG } from '@/config/adaptiveLearningConfig';

export interface IntervalInput {
  sm2IntervalDays: number;
  isCorrect: boolean;
  examDday: number;
  errorGene?: ErrorGeneCategory;
  isColdStart?: boolean;
}

export interface IntervalResult {
  finalIntervalDays: number;
  urgencyMultiplier: number;
  errorCompression: number;
  baseInterval: number;
}

function safeNumber(v: number | undefined | null, fallback: number): number {
  if (v === undefined || v === null || Number.isNaN(v)) return fallback;
  return v;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * 根据距考试天数获取紧迫乘数
 * examDday < 0 视为未设置，返回 DEFAULT_URGENCY_MULTIPLIER
 */
export function getUrgencyMultiplier(examDday: number): number {
  const dday = safeNumber(examDday, -1);
  if (dday < 0) {
    return ERROR_COMPRESSION_CONFIG.DEFAULT_URGENCY_MULTIPLIER;
  }
  const tiers = EXAM_URGENCY_CONFIG.TIERS;
  for (const tier of tiers) {
    if (dday >= tier.minDays && dday < tier.maxDays) {
      return tier.multiplier;
    }
  }
  return ERROR_COMPRESSION_CONFIG.DEFAULT_URGENCY_MULTIPLIER;
}

/**
 * 根据答对/答错状态与错因获取间隔压缩系数
 * - 答对：CORRECT_COMPRESSION(1.0)，不压缩
 * - 答错冷启动/无错因：unknown 默认值
 * - 答错且有明确错因：查表取值
 */
export function getErrorCompression(
  isCorrect: boolean,
  errorGene?: ErrorGeneCategory,
  isColdStart: boolean = false,
): number {
  if (isCorrect) {
    return ERROR_COMPRESSION_CONFIG.CORRECT_COMPRESSION;
  }
  if (isColdStart || !errorGene) {
    return ERROR_COMPRESSION_CONFIG.COMPRESSION.unknown;
  }
  const c = ERROR_COMPRESSION_CONFIG.COMPRESSION[errorGene];
  return c ?? ERROR_COMPRESSION_CONFIG.COMPRESSION.unknown;
}

/**
 * 完整间隔修正：SM-2原始间隔 × 考期乘数 × 错因压缩系数，保底MIN_INTERVAL_DAYS
 */
export function adjustInterval(input: IntervalInput): IntervalResult {
  const { isCorrect, errorGene, isColdStart } = input;
  const sm2IntervalDays = safeNumber(input.sm2IntervalDays, 0);
  const examDday = safeNumber(input.examDday, -1);

  const base = Math.max(0, sm2IntervalDays);
  const urgency = getUrgencyMultiplier(examDday);
  const compression = getErrorCompression(isCorrect, errorGene, isColdStart);

  const raw = base * urgency * compression;
  const clampedRaw = Number.isNaN(raw) ? 0 : raw;
  const finalDays = Math.max(
    ERROR_COMPRESSION_CONFIG.MIN_COMPRESSED_INTERVAL,
    round1(clampedRaw),
  );

  return {
    finalIntervalDays: finalDays,
    urgencyMultiplier: urgency,
    errorCompression: compression,
    baseInterval: base,
  };
}
