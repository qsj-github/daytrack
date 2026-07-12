/**
 * 自适应学习算法配置常量
 * 所有阈值集中管理，便于AB测试调参，禁止在业务逻辑中硬编码魔法数字
 */

// ==================== 错误模式规则引擎配置 ====================

export const ERROR_DIAGNOSIS_CONFIG = {
  /** 粗心判定：答题耗时 < 此值(ms) 且 历史正确率 > 此值 */
  CARELESS_RESPONSE_TIME_MS: 15_000,
  CARELESS_HISTORY_ACCURACY: 0.7,

  /** 审题不清判定：修改答案次数 >= 此值 */
  MISREADING_OPTION_CHANGES: 2,

  /** 计算/遗忘时间阈值 */
  CALCULATION_MIN_THINK_MS: 30_000,
  FORGOTTEN_RESPONSE_TIME_MS: 20_000,
  FORGOTTEN_DAYS_SINCE_REVIEW: 3,

  /** 概念误解判定：同知识点连续错 >= 此次数 */
  MISUNDERSTOOD_CONSECUTIVE_WRONG: 2,

  /** 时间压力判定：考试模式且单题耗时 < 平均此比例 */
  TIME_PRESSURE_RATIO: 0.5,

  /** 历史统计窗口大小 */
  HISTORY_WINDOW_SIZE: 10,

  /** 触发LLM兜底的置信度阈值（低于此值才调LLM） */
  LLM_CONFIDENCE_THRESHOLD: 0.5,

  /** 单用户单日LLM调用次数上限 */
  MAX_LLM_CALLS_PER_DAY: 5,
} as const;

// ==================== 根因溯源配置 ====================

export const ROOT_CAUSE_CONFIG = {
  /** BFS最大溯源深度 */
  MAX_TRACE_DEPTH: 3,
  /** 加深BFS深度的阈值（降难度仍错时） */
  DEEP_TRACE_DEPTH: 4,
  /** 前置点薄弱阈值（掌握度 < 此值才被考虑为根因） */
  PREREQ_WEAK_THRESHOLD: 0.4,
  /** 根因候选最低分数（低于此值认为无前置漏洞，返回自身） */
  MIN_ROOT_CAUSE_SCORE: 0.2,
  /** 深度惩罚系数：一级/二级/三级前置 */
  DEPTH_PENALTY: [1.0, 0.6, 0.3, 0.15] as const,
  /** 自身薄弱判定阈值：最近N次正确率 < 此值 */
  SELF_WEAK_ACCURACY: 0.4,
  /** 自身薄弱统计窗口 */
  SELF_WEAK_WINDOW: 5,
} as const;

// ==================== 漏洞传播配置 ====================

export const PROPAGATION_CONFIG = {
  /** 根因惩罚系数：penalty = (1 - m(root)) × 此值 */
  BASE_PENALTY_COEF: 0.3,
  /** 后继节点关系强度：一级/二级/三级 */
  SUCCESSOR_STRENGTH: [0.8, 0.4, 0.15] as const,
  /** 掌握度保底值（不清零） */
  MIN_MASTERY: 0.1,
  /** 传播最大深度 */
  MAX_PROPAGATION_DEPTH: 3,
} as const;

// ==================== 多因子q值配置 ====================

export const Q_FACTOR_CONFIG = {
  /** 答对基础分 */
  CORRECT_BASE_SCORE: 3.5,
  /** 答错基础分 */
  INCORRECT_BASE_SCORE: 1.0,
  /** 速度因子最大加分 */
  SPEED_BONUS_MAX: 0.6,
  /** 速度因子：答题用时在此阈值(ms)内线性加分 */
  SPEED_THRESHOLD_MS: 60_000,
  /** 稳定性因子最大加分 */
  STABILITY_BONUS_MAX: 0.5,
  /** 稳定性因子：连续答对次数上限 */
  STABILITY_MAX_STREAK: 5,
  /** 自信度因子加分（一次选对不犹豫） */
  CONFIDENCE_BONUS: 0.4,
  /** 各错因惩罚值（从q值中扣减） */
  ERROR_PENALTY: {
    careless: 0.2,
    misreading: 0.3,
    calculation: 0.5,
    'concept-forgotten': 1.2,
    'concept-misunderstood': 1.5,
    confusion: 1.2,
    'application-failure': 0.8,
    method: 0.6,
    'time-pressure': 0.3,
    'logic-gap': 0.8,
    'knowledge-gap': 1.0,
    unknown: 0.8,
  } as Record<ErrorGeneCategoryFromConfig, number>,
  /** 考期激励最大加分 */
  DDAY_BONUS_MAX: 0.3,
  /** 考期激励生效阈值（天） */
  DDAY_THRESHOLD_DAYS: 30,
  /** q值合法区间 */
  Q_MIN: 0,
  Q_MAX: 5,
  /** 冷启动历史题数阈值 */
  COLD_START_RECORD_THRESHOLD: 3,
  /** 答题计时兜底上下限(ms)，异常值截断 */
  RESPONSE_TIME_MIN_MS: 1000,
  RESPONSE_TIME_MAX_MS: 60_000,
} as const;

type ErrorGeneCategoryFromConfig =
  | 'careless' | 'misreading' | 'calculation'
  | 'concept-forgotten' | 'concept-misunderstood'
  | 'confusion' | 'application-failure' | 'method' | 'time-pressure'
  | 'logic-gap' | 'knowledge-gap' | 'unknown';

// ==================== 考期动态间隔配置 ====================

export const EXAM_URGENCY_CONFIG = {
  /** 考期紧迫系数档位：[dDay下限, dDay上限, multiplier] */
  TIERS: [
    { minDays: 90, maxDays: Infinity, multiplier: 1.0 },
    { minDays: 60, maxDays: 90, multiplier: 0.8 },
    { minDays: 30, maxDays: 60, multiplier: 0.6 },
    { minDays: 14, maxDays: 30, multiplier: 0.4 },
    { minDays: 7, maxDays: 14, multiplier: 0.25 },
    { minDays: 0, maxDays: 7, multiplier: 0.15 },
  ] as const,
  /** 最短间隔（天）——防止极端压缩导致同一天重复推题 */
  MIN_INTERVAL_DAYS: 0.5,
  /** 首次答错强制间隔（天） */
  FIRST_WRONG_INTERVAL: 1,
} as const;

// ==================== 错因间隔压缩配置 ====================

export const ERROR_COMPRESSION_CONFIG = {
  /** 各错因对应的间隔压缩系数(乘以SM-2原始间隔)：<1=提前复习，>1=延长间隔 */
  COMPRESSION: {
    careless: 1.1,
    misreading: 1.0,
    calculation: 0.7,
    'concept-forgotten': 0.35,
    'concept-misunderstood': 0.2,
    confusion: 0.25,
    'application-failure': 0.5,
    method: 0.6,
    'time-pressure': 1.0,
    'logic-gap': 0.5,
    'knowledge-gap': 0.25,
    unknown: 0.6,
  } as Record<ErrorGeneCategoryFromConfig, number>,
  /** 答对时的压缩系数（不压缩） */
  CORRECT_COMPRESSION: 1.0,
  /** 最大压缩后间隔（天）——防止压缩到0 */
  MIN_COMPRESSED_INTERVAL: 0.5,
  /** 考期未设置时使用的默认乘数 */
  DEFAULT_URGENCY_MULTIPLIER: 1.0,
} as const;

// ==================== i+1难度匹配配置 ====================

export const DIFFICULTY_CONFIG = {
  /** 用户能力估计半衰期（天） */
  ABILITY_DECAY_HALFLIFE_DAYS: 14,
  /** EWMA更新学习率（每次答题的权重） */
  ABILITY_UPDATE_ALPHA: 0.3,
  /** 难度数值映射 */
  DIFFICULTY_NUM: { easy: 0, medium: 1, hard: 2 } as Record<string, number>,
  NUM_DIFFICULTY: ['easy', 'medium', 'hard'] as const,
  /** 难度偏差控制：最大允许跳级 */
  MAX_DIFF_STEP: 1,
  /** 选题优先级权重 */
  PRIORITY_WEIGHTS: {
    examFreq: 40,
    masteryGap: 35,
    forgetting: 25,
  },
  /** 顽固错题降级阈值：连续错 >= 此次数强制降easy */
  STUBBORN_WRONG_THRESHOLD: 3,
  /** 新用户默认能力（medium=1） */
  NEW_USER_ABILITY: 1,
  /** 能力值合法区间 */
  ABILITY_MIN: 0,
  ABILITY_MAX: 2,
  /** 答对时能力观测值相对题目难度的偏移 */
  CORRECT_OFFSET: 0.5,
  /** 答错时能力观测值相对题目难度的偏移 */
  WRONG_OFFSET: -0.5,
  /** 冷启动时是否允许遗忘类/历史稳定类判定 */
  COLD_START_MIN_HISTORY: 3,
} as const;

// ==================== WeaknessPlan状态机配置 ====================

export type WeaknessPlanStage = 'identified' | 'consolidating' | 'graduated';

export const WEAKNESS_PLAN_CONFIG = {
  /** 连续错TRIGGER_STREAK次触发弱项计划 */
  TRIGGER_STREAK: 3,
  /** 识别(identified)阶段持续天数：7天强化训练 */
  IDENTIFIED_DURATION_DAYS: 7,
  /** identified阶段连续正确此数则退出到consolidating */
  IDENTIFIED_EXIT_CORRECT: 2,
  /** 掌握度≥此值时identified阶段直接退出 */
  MASTERY_EXIT_THRESHOLD: 0.6,
  /** 巩固(consolidating)阶段持续天数：2天 */
  CONSOLIDATION_DURATION_DAYS: 2,
  /** consolidating阶段连续正确此数则毕业 */
  CONSOLIDATION_GRADUATE_CORRECT: 2,
  /** 毕业(graduated)冷却期：14天内不再重复触发，防标签疲劳 */
  GRADUATED_COOLDOWN_DAYS: 14,
  /** 冷启动最少历史：低于此次数不触发弱项计划 */
  COLD_START_MIN_HISTORY: 3,
} as const;

// ==================== 每日推题队列配置 ====================

export interface ExamPhaseRatio {
  totalQuestions: number;
  dueRatio: number;
  weakRatio: number;
  warmupRatio: number;
}

export const DAILY_QUEUE_CONFIG = {
  /** 每日推荐总题数（非冲刺期） */
  DEFAULT_DAILY_COUNT: 20,
  /** 到期复习题占比 */
  DUE_REVIEW_RATIO: 0.4,
  /** 薄弱知识点新题占比 */
  WEAK_NEW_RATIO: 0.35,
  /** 已掌握保温题占比 */
  WARMUP_RATIO: 0.25,
  /** 考试阶段阈值（距考试天数）及对应配比 */
  EXAM_PHASES: {
    /** ≥30天：正常 */
    NORMAL_MIN_DAYS: 30,
    NORMAL: { totalQuestions: 20, dueRatio: 0.4, weakRatio: 0.35, warmupRatio: 0.25 } as ExamPhaseRatio,
    /** 7-30天：薄弱占比提升 */
    STRENGTHEN_MIN_DAYS: 7,
    STRENGTHEN: { totalQuestions: 20, dueRatio: 0.35, weakRatio: 0.45, warmupRatio: 0.2 } as ExamPhaseRatio,
    /** 3-7天：强化到期复习 */
    SPRINT_MIN_DAYS: 3,
    SPRINT: { totalQuestions: 15, dueRatio: 0.6, weakRatio: 0.3, warmupRatio: 0.1 } as ExamPhaseRatio,
    /** <3天：只练到期错题 */
    CRAM: { totalQuestions: 10, dueRatio: 1.0, weakRatio: 0, warmupRatio: 0 } as ExamPhaseRatio,
  },
} as const;
