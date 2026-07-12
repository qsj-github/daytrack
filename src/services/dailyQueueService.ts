/**
 * 每日智能推题队列服务（E模块）
 *
 * 按考试阶段动态调整配比：
 * - ≥30天：20题 (到期40% + 薄弱35% + 保温25%)
 * - 7-30天：20题 (到期35% + 薄弱45% + 保温20%)
 * - 3-7天：15题 (到期60% + 薄弱30% + 保温10%)
 * - <3天：10题 (到期100%)
 *
 * 选题策略：
 * 1. 每类题按优先级排序（到期题按超期天数、薄弱按掌握缺口、保温按距上次复习时间）
 * 2. 按配比从各来源取题
 * 3. 某类题不足时从其他类回填，保证总量
 * 4. 按 id 去重
 */
import {
  DAILY_QUEUE_CONFIG,
  type ExamPhaseRatio,
} from '@/config/adaptiveLearningConfig';

export type QueueSource = 'due' | 'weak' | 'warmup';

export interface QueueItem {
  id: string;
  source: QueueSource;
  priority: number;
  difficulty: 'easy' | 'medium' | 'hard';
  examFreq: number;
  dueForReview: boolean;
  isWeak: boolean;
  isMastered: boolean;
  overdueDays?: number;
}

interface BuildQueueInput {
  dueQuestions: QueueItem[];
  weakQuestions: QueueItem[];
  warmupQuestions: QueueItem[];
  examDday: number | null;
}

const CFG = DAILY_QUEUE_CONFIG;
const PHASES = CFG.EXAM_PHASES;

/**
 * 根据距考试天数返回对应阶段的配比配置。
 * dday=null 视为 NORMAL（无考试日期设置）。
 */
export function resolveExamPhase(dday: number | null): ExamPhaseRatio {
  if (dday === null || Number.isNaN(dday) || dday < 0) {
    return PHASES.NORMAL;
  }
  if (dday >= PHASES.NORMAL_MIN_DAYS) return PHASES.NORMAL;
  if (dday >= PHASES.STRENGTHEN_MIN_DAYS) return PHASES.STRENGTHEN;
  if (dday >= PHASES.SPRINT_MIN_DAYS) return PHASES.SPRINT;
  return PHASES.CRAM;
}

function splitByRatio(total: number, ratios: [number, number, number]): [number, number, number] {
  const [ra, rb, rc] = ratios;
  const sum = ra + rb + rc;
  if (sum === 0) return [0, 0, 0];
  const na = Math.floor(total * ra);
  const nb = Math.floor(total * rb);
  const nc = total - na - nb;
  return [na, nb, nc];
}

function sortByPriority(items: QueueItem[]): QueueItem[] {
  return [...items].sort((a, b) => {
    if (a.source === 'due' && b.source === 'due') {
      const odA = a.overdueDays ?? 0;
      const odB = b.overdueDays ?? 0;
      if (odA !== odB) return odB - odA;
    }
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.examFreq !== a.examFreq) return b.examFreq - a.examFreq;
    return 0;
  });
}

/**
 * 从sources中按顺序取n个不重复的题，返回 [已取的题, 剩余可选池(扁平化, 已按优先级排序)]
 */
function takeFromPools(
  n: number,
  primaryPool: QueueItem[],
  fallbackPool: QueueItem[],
  takenIds: Set<string>,
): { taken: QueueItem[]; newTakenIds: Set<string> } {
  const taken: QueueItem[] = [];
  const newIds = new Set<string>(takenIds);

  for (const pool of [primaryPool, fallbackPool]) {
    for (const item of pool) {
      if (taken.length >= n) break;
      if (newIds.has(item.id)) continue;
      taken.push(item);
      newIds.add(item.id);
    }
    if (taken.length >= n) break;
  }
  return { taken, newTakenIds: newIds };
}

/**
 * 构建每日练习队列。
 * 返回的题目按 [到期题 → 薄弱题 → 保温题] 顺序排列，每类内部按优先级降序。
 */
export function buildDailyQueue(input: BuildQueueInput): QueueItem[] {
  const { dueQuestions, weakQuestions, warmupQuestions, examDday } = input;
  const phase = resolveExamPhase(examDday);

  const sortedDue = sortByPriority(dueQuestions);
  const sortedWeak = sortByPriority(weakQuestions);
  const sortedWarm = sortByPriority(warmupQuestions);

  const isCramPhase = phase.weakRatio === 0 && phase.warmupRatio === 0;
  const availableTotal = isCramPhase
    ? dueQuestions.length
    : dueQuestions.length + weakQuestions.length + warmupQuestions.length;

  const total = Math.min(phase.totalQuestions, availableTotal);

  if (total === 0) return [];

  const [nDue, nWeak, nWarm] = splitByRatio(
    total,
    [phase.dueRatio, phase.weakRatio, phase.warmupRatio],
  );

  const result: QueueItem[] = [];
  const takenIds = new Set<string>();

  const dueFallback = isCramPhase ? [] : [...sortedWeak, ...sortedWarm];
  const { taken: dueTaken, newTakenIds: afterDue } = takeFromPools(
    nDue, sortedDue, dueFallback, takenIds,
  );
  result.push(...dueTaken);

  if (nWeak > 0 || nWarm > 0) {
    const remainingAfterDue = [
      ...sortedDue.filter(q => !afterDue.has(q.id)),
      ...sortedWeak.filter(q => !afterDue.has(q.id)),
      ...sortedWarm.filter(q => !afterDue.has(q.id)),
    ];
    const weakPool = sortedWeak.filter(q => !afterDue.has(q.id));
    const weakFallback = nWarm > 0 ? remainingAfterDue : remainingAfterDue.filter(q => q.source !== 'warmup');
    const { taken: weakTaken, newTakenIds: afterWeak } = takeFromPools(
      nWeak, weakPool, nWeak > 0 ? weakFallback : [], afterDue,
    );
    result.push(...weakTaken);

    if (nWarm > 0) {
      const warmPool = sortedWarm.filter(q => !afterWeak.has(q.id));
      const remainingAfterWeak = [
        ...sortedDue.filter(q => !afterWeak.has(q.id)),
        ...sortedWeak.filter(q => !afterWeak.has(q.id)),
        ...sortedWarm.filter(q => !afterWeak.has(q.id)),
      ];
      const { taken: warmTaken } = takeFromPools(
        nWarm, warmPool, remainingAfterWeak, afterWeak,
      );
      result.push(...warmTaken);
    }
  }

  return result;
}
