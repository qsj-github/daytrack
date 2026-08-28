/**
 * 错误模式诊断规则引擎（B模块）
 * 纯行为信号规则判定，覆盖80%高频场景，复杂场景标记needsLLM兜底
 */
import type { ErrorDiagnosisResult, ErrorGeneCategory, PracticeQuestion, PracticeRecord } from '@/types';
import { ERROR_DIAGNOSIS_CONFIG, DIFFICULTY_CONFIG } from '@/config/adaptiveLearningConfig';

export interface DiagnosisContext {
  record: PracticeRecord;
  question: PracticeQuestion;
  historyRecords: PracticeRecord[];
  isExamMode: boolean;
  examDday: number;
  avgTimePerQuestion?: number;
}

interface HistoryStats {
  total: number;
  correct: number;
  accuracy: number;
  sameNodeRecords: PracticeRecord[];
  sameNodeConsecutiveWrong: number;
  daysSinceLastReview: number;
}

function computeHistoryStats(ctx: DiagnosisContext): HistoryStats {
  const { record, historyRecords } = ctx;
  const nodeId = record.nodeId || ctx.question.nodeId;
  // 按答题时间升序排序，保证"从最新往回数连续错"不依赖调用方的传入顺序
  const sameNodeRecords = nodeId
    ? historyRecords
        .filter(r => r.nodeId === nodeId)
        .sort((a, b) => a.answeredAt - b.answeredAt)
    : [];

  let consecutiveWrong = 0;
  for (let i = sameNodeRecords.length - 1; i >= 0; i--) {
    const rec = sameNodeRecords[i];
    if (!rec) continue;
    if (!rec.isCorrect) consecutiveWrong++;
    else break;
  }

  const total = historyRecords.length;
  const correct = historyRecords.filter(r => r.isCorrect).length;
  const accuracy = total > 0 ? correct / total : 0;

  const lastReview = record.lastReviewedAt;
  const daysSince = lastReview
    ? (Date.now() - lastReview) / (1000 * 60 * 60 * 24)
    : 999;

  return {
    total,
    correct,
    accuracy,
    sameNodeRecords,
    sameNodeConsecutiveWrong: consecutiveWrong,
    daysSinceLastReview: daysSince,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 核心规则判定函数
 * 按优先级匹配：高置信度规则优先（粗心/审题/时间压力 > 遗忘/误解 > 混淆/应用/方法 > LLM兜底）
 */
export function classifyErrorGene(ctx: DiagnosisContext): ErrorDiagnosisResult {
  const cfg = ERROR_DIAGNOSIS_CONFIG;
  const coldCfg = DIFFICULTY_CONFIG;
  const { record, isExamMode, examDday, avgTimePerQuestion } = ctx;
  const stats = computeHistoryStats(ctx);
  const isColdStart = stats.total < coldCfg.COLD_START_MIN_HISTORY;

  const respTime = record.responseTimeMs ?? 60_000;
  const changes = record.optionChangeCount ?? 0;
  const firstOpt = record.firstOption;
  const correctOpt = record.correctAnswer;

  let bestCategory: ErrorGeneCategory = 'logic-gap';
  let bestConfidence = 0;

  if (isExamMode && avgTimePerQuestion) {
    const isTimePressure = respTime < avgTimePerQuestion * cfg.TIME_PRESSURE_RATIO
      && examDday <= 1;
    if (isTimePressure) {
      bestCategory = 'time-pressure';
      bestConfidence = 0.8;
    }
  }

  if (!isColdStart && stats.sameNodeConsecutiveWrong >= cfg.MISUNDERSTOOD_CONSECUTIVE_WRONG) {
    const conf = clamp(0.6 + stats.sameNodeConsecutiveWrong * 0.1, 0.6, 0.9);
    if (conf > bestConfidence) {
      bestCategory = 'concept-misunderstood';
      bestConfidence = conf;
    }
  }

  if (!isColdStart) {
    const isForgotten = respTime < cfg.FORGOTTEN_RESPONSE_TIME_MS
      && changes === 0
      && stats.daysSinceLastReview >= cfg.FORGOTTEN_DAYS_SINCE_REVIEW;
    if (isForgotten) {
      const conf = clamp(0.5 + (stats.daysSinceLastReview - cfg.FORGOTTEN_DAYS_SINCE_REVIEW) * 0.05, 0.5, 0.85);
      if (conf > bestConfidence) {
        bestCategory = 'concept-forgotten';
        bestConfidence = conf;
      }
    }
  }

  if (changes >= cfg.MISREADING_OPTION_CHANGES) {
    const conf = clamp(0.5 + changes * 0.1, 0.5, 0.9);
    if (conf > bestConfidence) {
      bestCategory = 'misreading';
      bestConfidence = conf;
    }
  }

  const isCarelessCandidate = respTime < cfg.CARELESS_RESPONSE_TIME_MS
    && changes === 0
    && stats.accuracy >= cfg.CARELESS_HISTORY_ACCURACY
    && stats.daysSinceLastReview < cfg.FORGOTTEN_DAYS_SINCE_REVIEW;

  if (isCarelessCandidate && !isColdStart && bestConfidence < 0.7) {
    bestCategory = 'careless';
    bestConfidence = 0.85;
  }

  if (!isColdStart && firstOpt && correctOpt && bestConfidence < 0.6) {
    const isConfusion = firstOpt !== correctOpt
      && firstOpt !== record.userAnswer
      && respTime > 30_000;
    if (isConfusion) {
      bestCategory = 'confusion';
      bestConfidence = 0.6;
    }
  }

  if (bestCategory === 'logic-gap' || bestConfidence < cfg.LLM_CONFIDENCE_THRESHOLD) {
    if (!isColdStart && respTime > 60_000 && changes >= 1) {
      bestCategory = 'application-failure';
      bestConfidence = 0.55;
    } else if (!isColdStart && bestConfidence === 0) {
      bestCategory = 'logic-gap';
      bestConfidence = 0.4;
    }
  }

  const needsLLM = bestCategory === 'logic-gap'
    || bestConfidence < cfg.LLM_CONFIDENCE_THRESHOLD;

  const reasonMap: Record<ErrorGeneCategory, string> = {
    careless: '答题过快且历史表现良好，判断为粗心失误',
    misreading: '多次修改答案，可能存在审题不清',
    calculation: '解题思路正确但最终结果有误，可能是计算失误',
    'concept-forgotten': '答题速度快且久未复习，判断为概念遗忘',
    'concept-misunderstood': '同知识点连续出错，判断为概念理解有偏差',
    confusion: '答案在多个选项间犹豫，可能是知识点混淆',
    'application-failure': '思考时间较长但未能正确作答，知识点应用存在困难',
    method: '解题方法可能需要调整',
    'time-pressure': '考试时间紧张导致仓促作答',
    'logic-gap': '规则无法确定错因，需要深度分析',
    'knowledge-gap': '前置知识点存在缺失导致无法正确作答',
    unknown: '错因不明确，需要进一步分析',
  };

  return {
    category: bestCategory,
    confidence: clamp(bestConfidence, 0, 1),
    needsLLM,
    reason: reasonMap[bestCategory],
  };
}

/**
 * 检查用户今日LLM调用次数是否超限
 */
export async function checkLLMRateLimit(userId: string): Promise<boolean> {
  const { db } = await import('@/lib/db');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStart = today.getTime();
  const todayCalls = await db.practiceRecords
    .where('userId').equals(userId)
    .and(r => (r.answeredAt ?? 0) >= todayStart && r.errorGeneConfidence != null && r.errorGene === 'logic-gap')
    .count();
  return todayCalls < ERROR_DIAGNOSIS_CONFIG.MAX_LLM_CALLS_PER_DAY;
}
