/**
 * 自适应难度匹配服务（C模块）
 *
 * 1. EWMA能力估计：按知识点维护连续值θ∈[0,2]，带时间半衰期向均值回归
 * 2. i+1难度推荐：基于θ推荐最适合的题目难度，顽固错题强制降级
 * 3. 多候选题选择：到期复习优先 > 考频加权 > 掌握度缺口
 *
 * 纯函数实现，能力值持久化由调用方(usePracticeStore/knowledgeGraphService)负责。
 */
import type { PracticeQuestion } from '@/types';
import { DIFFICULTY_CONFIG } from '@/config/adaptiveLearningConfig';

export interface AbilityEstimate {
  nodeId: string;
  theta: number;
  updatedAt: number;
}

export interface AbilityRecord {
  difficulty: 'easy' | 'medium' | 'hard';
  isCorrect: boolean;
  answeredAt: number;
}

export interface QuestionForDifficulty {
  id: string;
  difficulty: 'easy' | 'medium' | 'hard';
  examFreq: number;
  masteryGap: number;
  dueForReview: boolean;
}

interface UpdateAbilityInput {
  currentTheta: number;
  questionDifficulty: 'easy' | 'medium' | 'hard';
  isCorrect: boolean;
  alpha?: number;
}

interface EstimateInput {
  nodeId: string;
  records: AbilityRecord[];
  now: number;
}

interface PickQuestionInput {
  questions: QuestionForDifficulty[];
  targetDifficulty: 'easy' | 'medium' | 'hard';
  examFreqMap: Map<string, number>;
  now: number;
}

function clamp(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function safeNumber(v: number | undefined | null, fallback: number): number {
  if (v === undefined || v === null || Number.isNaN(v)) return fallback;
  return v;
}

/**
 * 时间衰减：按半衰期向默认能力(NEW_USER_ABILITY=1.0)回归
 * decayed = mean + (theta - mean) * 0.5^(Δt/halfLife)
 */
export function decayAbility(ability: AbilityEstimate, now: number): number {
  const cfg = DIFFICULTY_CONFIG;
  const mean = cfg.NEW_USER_ABILITY;
  const safeTheta = clamp(safeNumber(ability.theta, mean), cfg.ABILITY_MIN, cfg.ABILITY_MAX);
  const safeUpdatedAt = safeNumber(ability.updatedAt, now);
  const safeNow = safeNumber(now, safeUpdatedAt);
  const dt = Math.max(0, safeNow - safeUpdatedAt);
  const halfLifeMs = cfg.ABILITY_DECAY_HALFLIFE_DAYS * 24 * 60 * 60 * 1000;
  const decayFactor = Math.pow(0.5, dt / halfLifeMs);
  const decayed = mean + (safeTheta - mean) * decayFactor;
  return clamp(decayed, cfg.ABILITY_MIN, cfg.ABILITY_MAX);
}

/**
 * 单次EWMA更新：θ_new = θ + α × (obs - θ)
 * obs = diffNum + (isCorrect ? CORRECT_OFFSET : WRONG_OFFSET)
 */
export function updateAbility(input: UpdateAbilityInput): number {
  const cfg = DIFFICULTY_CONFIG;
  const alpha = safeNumber(input.alpha, cfg.ABILITY_UPDATE_ALPHA);
  const currentTheta = clamp(safeNumber(input.currentTheta, cfg.NEW_USER_ABILITY), cfg.ABILITY_MIN, cfg.ABILITY_MAX);
  const diffNum = cfg.DIFFICULTY_NUM[input.questionDifficulty] ?? cfg.NEW_USER_ABILITY;
  const offset = input.isCorrect ? cfg.CORRECT_OFFSET : cfg.WRONG_OFFSET;
  const obs = clamp(diffNum + offset, cfg.ABILITY_MIN, cfg.ABILITY_MAX);
  const updated = currentTheta + alpha * (obs - currentTheta);
  return clamp(updated, cfg.ABILITY_MIN, cfg.ABILITY_MAX);
}

/**
 * 从历史答题记录综合估计能力：
 * - 无记录/冷启动：返回默认能力
 * - 逐条按时间顺序应用EWMA，初始值为默认能力
 */
export function estimateAbility(input: EstimateInput): AbilityEstimate {
  const cfg = DIFFICULTY_CONFIG;
  const { records, now } = input;

  if (records.length === 0) {
    return { nodeId: input.nodeId, theta: cfg.NEW_USER_ABILITY, updatedAt: now };
  }

  const sorted = [...records].sort((a, b) => a.answeredAt - b.answeredAt);

  let theta: number = cfg.NEW_USER_ABILITY;
  let lastTime = safeNumber(sorted[0]?.answeredAt, now);

  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    if (!r) continue;
    const ansTime = safeNumber(r.answeredAt, lastTime);
    const dt = Math.max(0, ansTime - lastTime);
    if (dt > 0 && i > 0) {
      const halfLifeMs = cfg.ABILITY_DECAY_HALFLIFE_DAYS * 24 * 60 * 60 * 1000;
      const decayFactor = Math.pow(0.5, dt / halfLifeMs);
      theta = cfg.NEW_USER_ABILITY + (theta - cfg.NEW_USER_ABILITY) * decayFactor;
    }
    theta = updateAbility({
      currentTheta: theta,
      questionDifficulty: r.difficulty,
      isCorrect: r.isCorrect,
    });
    lastTime = ansTime;
  }

  const finalDt = Math.max(0, safeNumber(now, lastTime) - lastTime);
  if (finalDt > 0 && sorted.length > 0) {
    const halfLifeMs = cfg.ABILITY_DECAY_HALFLIFE_DAYS * 24 * 60 * 60 * 1000;
    const decayFactor = Math.pow(0.5, finalDt / halfLifeMs);
    theta = cfg.NEW_USER_ABILITY + (theta - cfg.NEW_USER_ABILITY) * decayFactor;
    lastTime = safeNumber(now, lastTime);
  }

  return {
    nodeId: input.nodeId,
    theta: clamp(theta, cfg.ABILITY_MIN, cfg.ABILITY_MAX),
    updatedAt: lastTime,
  };
}

/**
 * i+1难度推荐：
 * - 冷启动 → medium（安全默认）
 * - 连续错≥STUBBORN_WRONG_THRESHOLD → easy（顽固错题降级）
 * - θ<0.5 → easy, 0.5≤θ<1.5 → medium, θ≥1.5 → hard
 */
export function recommendDifficulty(
  theta: number,
  consecutiveWrong: number,
  isColdStart: boolean,
): 'easy' | 'medium' | 'hard' {
  const cfg = DIFFICULTY_CONFIG;
  const safeTheta = clamp(safeNumber(theta, cfg.NEW_USER_ABILITY), cfg.ABILITY_MIN, cfg.ABILITY_MAX);
  const safeStreak = Math.max(0, safeNumber(consecutiveWrong, 0));

  if (isColdStart) return 'medium';
  if (safeStreak >= cfg.STUBBORN_WRONG_THRESHOLD) return 'easy';

  if (safeTheta < 0.5) return 'easy';
  if (safeTheta >= 1.5) return 'hard';
  return 'medium';
}

/**
 * 多候选题打分选择：
 * 1. 到期题优先
 * 2. 目标难度匹配优先（差一级次之，差两级最差）
 * 3. 同层内按 考频×0.4 + 掌握缺口×0.35 + 到期×0.25 打分
 */
export function pickNextQuestion(input: PickQuestionInput): QuestionForDifficulty | null {
  const cfg = DIFFICULTY_CONFIG;
  const { questions, targetDifficulty } = input;

  if (questions.length === 0) return null;

  const targetNum = cfg.DIFFICULTY_NUM[targetDifficulty] ?? 1;
  const w = cfg.PRIORITY_WEIGHTS;
  const maxFreq = Math.max(1, ...questions.map(q => q.examFreq));

  let best: QuestionForDifficulty | null = null;
  let bestScore = -Infinity;

  for (const q of questions) {
    const diffNum = cfg.DIFFICULTY_NUM[q.difficulty] ?? 1;
    const diffDist = Math.abs(diffNum - targetNum);
    if (diffDist > cfg.MAX_DIFF_STEP) continue;

    const diffMatch = 1 - diffDist * 0.5;
    const freqScore = q.examFreq / maxFreq;
    const gapScore = clamp(q.masteryGap, 0, 1);
    const dueScore = q.dueForReview ? 1 : 0;

    const score = diffMatch * (
      (w.examFreq / 100) * freqScore +
      (w.masteryGap / 100) * gapScore +
      (w.forgetting / 100) * dueScore +
      (q.dueForReview ? 0.5 : 0)
    );

    if (score > bestScore) {
      bestScore = score;
      best = q;
    }
  }

  if (!best) {
    const sorted = [...questions].sort((a, b) => {
      const da = Math.abs((cfg.DIFFICULTY_NUM[a.difficulty] ?? 1) - targetNum);
      const db = Math.abs((cfg.DIFFICULTY_NUM[b.difficulty] ?? 1) - targetNum);
      return da - db;
    });
    best = sorted[0] ?? null;
  }

  return best;
}

/**
 * 从PracticeQuestion列表转换为选题输入结构
 */
export function questionsToSelectable(
  questions: PracticeQuestion[],
  masteryMap: Map<string, number>,
  dueSet: Set<string>,
  freqMap: Map<string, number>,
): QuestionForDifficulty[] {
  return questions.map(q => ({
    id: q.id,
    difficulty: q.difficulty,
    examFreq: freqMap.get(q.id) ?? freqMap.get(q.nodeId ?? '') ?? 0,
    masteryGap: 1 - (masteryMap.get(q.nodeId ?? q.id) ?? 0.5),
    dueForReview: dueSet.has(q.id),
  }));
}
