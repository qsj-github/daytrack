/**
 * 弱项补强计划服务（D模块）
 *
 * 三阶段状态机（identified → consolidating → graduated）：
 * - identified（识别，7天强化）：同知识点连续错≥3次触发，连续对2次/掌握度≥0.6/超时→进入consolidating
 * - consolidating（巩固，2天）：连续对2次→毕业；任一错→回退identified；超时→强制毕业
 * - graduated（毕业）：14天冷却期内不再触发，防标签疲劳
 *
 * 纯函数，状态持久化由调用方负责。
 */
import { WEAKNESS_PLAN_CONFIG, type WeaknessPlanStage } from '@/config/adaptiveLearningConfig';

export interface AdaptiveWeaknessPlan {
  nodeId: string;
  stage: WeaknessPlanStage;
  consecutiveCorrect: number;
  startedAt: number;
  stageEnteredAt: number;
}

interface EvaluateInput {
  nodeId: string;
  existingPlan: AdaptiveWeaknessPlan | null;
  isCorrect: boolean;
  consecutiveWrongOnNode: number;
  mastery: number;
  totalHistoryCount: number;
  lastGraduatedAt: number | null;
  now: number;
}

const CFG = WEAKNESS_PLAN_CONFIG;
const DAY_MS = 24 * 60 * 60 * 1000;

function safeNumber(v: number | undefined | null, fallback: number): number {
  if (v === undefined || v === null || Number.isNaN(v)) return fallback;
  return v;
}

function clampMastery(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * 评估并更新指定知识点的弱项计划状态。
 * 返回新的WeaknessPlan（若仍在计划中）或null（计划结束/无需创建）。
 *
 * 注意：graduated阶段返回的plan应被调用方转存为lastGraduatedAt，之后从活跃plan中移除。
 */
export function evaluateWeaknessPlan(input: EvaluateInput): AdaptiveWeaknessPlan | null {
  const {
    nodeId,
    existingPlan,
    isCorrect,
    consecutiveWrongOnNode,
    mastery,
    totalHistoryCount,
    lastGraduatedAt,
    now,
  } = input;

  if (existingPlan && existingPlan.stage === 'graduated') {
    return null;
  }

  if (!existingPlan) {
    if (!shouldTriggerNew({
      isCorrect,
      consecutiveWrongOnNode,
      totalHistoryCount,
      lastGraduatedAt,
      now,
    })) {
      return null;
    }
    return {
      nodeId,
      stage: 'identified',
      consecutiveCorrect: 0,
      startedAt: now,
      stageEnteredAt: now,
    };
  }

  return transitionStage(existingPlan, { isCorrect, mastery, now });
}

function shouldTriggerNew(args: {
  isCorrect: boolean;
  consecutiveWrongOnNode: number;
  totalHistoryCount: number;
  lastGraduatedAt: number | null;
  now: number;
}): boolean {
  const { isCorrect, lastGraduatedAt, now } = args;
  const consecutiveWrongOnNode = Math.max(0, safeNumber(args.consecutiveWrongOnNode, 0));
  const totalHistoryCount = Math.max(0, safeNumber(args.totalHistoryCount, 0));
  if (isCorrect) return false;
  if (consecutiveWrongOnNode < CFG.TRIGGER_STREAK) return false;
  if (totalHistoryCount < CFG.COLD_START_MIN_HISTORY) return false;
  if (lastGraduatedAt !== null) {
    const cooldownMs = CFG.GRADUATED_COOLDOWN_DAYS * DAY_MS;
    const safeGrad = safeNumber(lastGraduatedAt, 0);
    if (now - safeGrad < cooldownMs) return false;
  }
  return true;
}

function daysBetween(a: number, b: number): number {
  const sa = safeNumber(a, b);
  const sb = safeNumber(b, a);
  return (sb - sa) / DAY_MS;
}

function transitionStage(
  plan: AdaptiveWeaknessPlan,
  args: { isCorrect: boolean; mastery: number; now: number },
): AdaptiveWeaknessPlan {
  const { isCorrect, now } = args;
  const mastery = clampMastery(safeNumber(args.mastery, 0));
  const safeConsecutiveCorrect = Math.max(0, Math.floor(safeNumber(plan.consecutiveCorrect, 0)));
  const safePlan = { ...plan, consecutiveCorrect: safeConsecutiveCorrect };

  if (safePlan.stage === 'identified') {
    const daysInStage = daysBetween(safePlan.stageEnteredAt, now);
    const timeout = daysInStage >= CFG.IDENTIFIED_DURATION_DAYS;

    if (timeout) {
      return {
        ...safePlan,
        stage: 'consolidating',
        consecutiveCorrect: 0,
        stageEnteredAt: now,
      };
    }

    if (!isCorrect) {
      return { ...safePlan, consecutiveCorrect: 0 };
    }

    const newStreak = safeConsecutiveCorrect + 1;
    const streakOk = newStreak >= CFG.IDENTIFIED_EXIT_CORRECT;
    const masteryOk = mastery >= CFG.MASTERY_EXIT_THRESHOLD;

    if (streakOk || masteryOk) {
      return {
        ...safePlan,
        stage: 'consolidating',
        consecutiveCorrect: 0,
        stageEnteredAt: now,
      };
    }
    return { ...safePlan, consecutiveCorrect: newStreak };
  }

  if (safePlan.stage === 'consolidating') {
    const daysInStage = daysBetween(safePlan.stageEnteredAt, now);
    const timeout = daysInStage >= CFG.CONSOLIDATION_DURATION_DAYS;

    if (timeout) {
      return {
        ...safePlan,
        stage: 'graduated',
        consecutiveCorrect: 0,
        stageEnteredAt: now,
      };
    }

    if (!isCorrect) {
      return {
        ...safePlan,
        stage: 'identified',
        consecutiveCorrect: 0,
        stageEnteredAt: now,
      };
    }

    const newStreak = safeConsecutiveCorrect + 1;
    const graduate = newStreak >= CFG.CONSOLIDATION_GRADUATE_CORRECT;

    if (graduate) {
      return {
        ...safePlan,
        stage: 'graduated',
        consecutiveCorrect: 0,
        stageEnteredAt: now,
      };
    }
    return { ...safePlan, consecutiveCorrect: newStreak };
  }

  return safePlan;
}

/**
 * 返回当前需要推送给用户的弱项计划列表（identified/consolidating且在阶段有效期内）。
 * graduated阶段不再推送。
 */
export function getWeaknessPlansDueForPush(
  plans: AdaptiveWeaknessPlan[],
  now: number,
): AdaptiveWeaknessPlan[] {
  return plans.filter((p) => {
    if (p.stage === 'graduated') return false;
    if (p.stage === 'identified') {
      return daysBetween(p.stageEnteredAt, now) < CFG.IDENTIFIED_DURATION_DAYS;
    }
    if (p.stage === 'consolidating') {
      return daysBetween(p.stageEnteredAt, now) < CFG.CONSOLIDATION_DURATION_DAYS;
    }
    return false;
  });
}
