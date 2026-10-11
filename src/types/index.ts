// ==================== 用户认证系统 ====================

import type { RAGSource } from '@/services/rag/streamService';

export type UserRole = 'admin' | 'user';

export interface UserProfile {
  targetSchool?: string;   // 目标院校
  examDate?: string;       // 考试日期 YYYY-MM-DD
  dailyGoalCount?: number; // 每日刷题目标（题数）
}

export interface User {
  id: string;              // uuid
  username: string;        // 登录用户名，唯一
  passwordHash: string;    // SHA-256 哈希
  role: UserRole;          // 角色
  nickname: string;        // 显示昵称
  avatar: string;          // 头像 emoji
  createdAt: number;
  profile?: UserProfile;   // 个人资料（可选，向后兼容）
}

// ==================== 标签系统 ====================

// 任务标签（独立表，支持颜色定制）
export interface TaskTag {
  id: string;           // uuid
  name: string;         // 标签名，如 "工作"、"紧急"
  color: string;        // Tailwind 颜色类，如 "blue"
  createdAt: number;    // 创建时间戳
}

// ==================== 任务系统 ====================

// 任务接口（扩展 tags 字段）
export interface Task {
  id: string;              // uuid
  title: string;           // 任务标题
  content?: string;        // 笔记内容
  status: 'todo' | 'in-progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  dueDate: string | null;     // YYYY-MM-DD 格式，可为空
  totalFocusTime: number;     // 累计专注时长，单位：秒
  tags: string[];             // ← 新增：标签数组（存 tag id）
  linkedQuestionIds?: string[];      // 关联题目 ID
  linkedWeaknessPlanIds?: string[];  // 关联补弱计划 ID
  linkedMaterialIds?: string[];      // 关联资料 ID
  createdAt: number;          // timestamp
  updatedAt: number;           // timestamp
}

// 页面类型
export type PageType = 'doc';

// 页面接口（元数据）
export interface Page {
  id: string;              // uuid
  title: string;           // 页面标题
  type: PageType;          // 页面类型
  parentId: string | null; // 父页面 ID，null 表示根页面（最多 2 层嵌套）
  taskId: string | null;   // 可选关联的任务 ID（仅 doc 类型）
  date: string | null;     // 日期，格式 YYYY-MM-DD
  tags: string[];          // ← 新增：标签数组（存 tag id）
  createdAt: number;
  updatedAt: number;
}

// 文档页面内容接口
export interface DocPageContent {
  id: string;        // 关联 pages.id
  blocks: object[];  // BlockNote JSON
}

// ==================== 学习资料系统 ====================

export type MaterialType = 'article' | 'pdf';
export type MaterialDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type MaterialStatus = 'not-started' | 'in-progress' | 'completed';

export interface StudyMaterial {
  id: string;              // uuid
  title: string;
  type: MaterialType;
  url: string | null;      // article 类型必填
  pdfData?: Uint8Array;
  tags: string[];          // 标签 ID 数组（复用 tags 表）
  difficulty: MaterialDifficulty;
  status: MaterialStatus;
  learningPathId: string | null;
  order: number;           // 路径内排序
  aiNoteId: string | null; // AI 笔记关联 pages.id
  summary: string;         // AI 摘要
  mermaidCode: string;     // AI 生成的 Mermaid 脑图代码
  linkedQuestionIds?: string[];  // 关联题目 ID
  nodeIds?: string[];           // 关联的知识点 ID 数组（如 ['ds-8.1-sort-concept', 'ds-8.2-quick-sort']）
  createdAt: number;
  updatedAt: number;
}

export interface LearningPath {
  id: string;
  title: string;
  description: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

// ==================== 简答题评分 ====================

/** 按小问分步评分结果 */
export interface ScoredSubQuestion {
  subId: string;        // "1" | "2" | "3"，对应题干 1）2）3）
  label: string;        // "（1）算法设计思想"
  maxScore: number;     // 该小问满分
  score: number;        // AI 给分
}

/** 评分结果缓存条目（按 hash(questionId+userAnswer) 命中） */
export interface EssayScoreCache {
  id: string;             // sha256(questionId + userAnswer).slice(0, 16)
  questionId: string;
  userAnswer: string;     // 冗余存储，便于调试
  score: number;
  maxScore: number;
  subScores?: ScoredSubQuestion[];  // 无小问结构时 undefined
  scoredAt: number;
  modelVersion: string;   // LLM 模型版本，便于后续标准迭代
}

// ==================== 练习题系统 ====================

export type QuestionType = 'choice' | 'multi-choice' | 'fill-blank' | 'short-answer' | 'judgment' | 'essay' | 'reading-comp' | 'math-problem' | 'translation' | 'writing' | 'match';
export type QuestionSource = 'textbook' | 'exam';

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; src: string; alt?: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'code'; language: string; code: string }
  | { type: 'math'; latex: string };

export interface PracticeQuestion {
  id: string;
  type: QuestionType;
  question: string;
  contentBlocks?: ContentBlock[]; // 支持富文本题干（图表、公式、代码）
  imageDir?: string;              // 题目关联的图片目录
  relatedImages?: string[];       // 题目关联的图片 URL 列表
  options?: string[];        // 选择题选项
  answer: string;            // 正确答案
  explanation?: string;      // 答案解析
  source: QuestionSource;
  sourceLabel?: string;      // "2024 408 真题" / "数据结构 第5章"
  subject: string;
  chapter?: string;
  nodeId?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  year?: number;
  pdfMaterialId?: string;  // 关联的 PDF 资料 ID
  pdfPage?: number;        // PDF 中的页码
  passage?: string;        // 英语阅读理解文章原文（纯文本，段落用 \n\n 分隔）
  passageHtml?: string;    // 文章原文（HTML格式，保留斜体/加粗等）
  section?: string;        // 阅读理解文章标识（如 "Text 1", "Text 2"）
  /** 阅读题定位：该题对应的原文段落索引（0-based，A2 锚点联动；数据标注字段，缺失时前端按篇内插值降级） */
  answerLocator?: { paragraphIndex: number };
  referenceAnswer?: string; // 翻译题参考译文 / 写作题参考范文
  maxScore?: number;        // 题目满分（简答题必填，选择题不需要）
  status?: 'needs_review'; // OCR 数据质量问题标记，需人工复核
  /** 图片加载状态（王道/408 导入器写入）：no_image / has_image / loaded */
  imageStatus?: 'no_image' | 'has_image' | 'loaded' | string;
  /** 关联的知识点标签 id 列表（如 ["ds-3-1","ds-6-5"]，见 *_knowledge_tags.json） */
  knowledgeNodeIds?: string[];
  /** 按小问的评分点（综合题导入时生成，如 [{point, score}]） */
  scoringPoints?: { point: string; score: number }[];
}

// ==================== 真题整卷模考 ====================

export type ExamSubjectArea = 'ds' | 'co' | 'os' | 'cn';

/** 整卷模考逐题明细 */
export interface MockExamQuestionDetail {
  questionId: string;
  /** 真实题号（1-40 单选 / 41-47 大题，2020 为 40-46） */
  questionNo: number;
  type: 'choice' | 'essay';
  userAnswer: string;
  /** 标准答案（结果页对答案用） */
  correctAnswer: string;
  /** 客观题自动判定结果；大题为 null（自评后由 selfScore 推导） */
  isCorrect: boolean | null;
  /** 得分：单选 0/2，大题自评分 */
  score: number;
  maxScore: number;
  subjectArea: ExamSubjectArea;
  /** 大题自评分（0 ~ maxScore；未评为 undefined） */
  selfScore?: number;
}

/** 真题整卷模考成绩（Dexie `mockExamResults` 表，v24+） */
export interface MockExamResult {
  id: string;
  userId: string;
  year: number;
  examId: string;
  /** 客观题得分（40×2 自动判） */
  objectiveScore: number;
  /** 主观题自评得分（已评部分合计） */
  subjectiveScore: number;
  totalScore: number;
  /** 卷面满分（150；2020 为 148） */
  fullScore: number;
  duration: number;
  startedAt: number;
  finishedAt: number;
  /** 大题是否全部自评完成 */
  selfGradingComplete: boolean;
  details: MockExamQuestionDetail[];
}

export interface PracticeRecord {
  id: string;
  questionId: string;
  userId: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  subject: string;
  chapter?: string;
  nodeId?: string;
  source: QuestionSource;
  sourceLabel?: string;
  answeredAt: number;
  reviewedCount: number;
  lastReviewedAt?: number;
  nextReviewAt?: number;
  // SM-2 扩展字段
  sm2EfFactor?: number;
  sm2Interval?: number;
  sm2Repetitions?: number;
  sm2LastQuality?: number;
  // 掌握度扩展
  masteryLevel?: MasteryLevel;
  isStubborn?: boolean;        // 纠错顽固: 3+ 次重练仍错
  // 学习行为埋点
  explanationViewedAt?: number;
  explanationViewedCount?: number;
  // —— 简答题评分字段（仅 essay/short-answer/translation/writing 填写）——
  score?: number;                  // 实际得分
  maxScore?: number;               // 题目满分
  scoreRate?: number;              // 得分率 0-1（score/maxScore）
  subScores?: ScoredSubQuestion[]; // 按小问分步（无小问结构时 undefined）

  // —— 答题行为埋点（阶段二新增）——
  responseTimeMs?: number;         // 答题总耗时(ms)
  optionChangeCount?: number;      // 修改答案次数(0=一次选定)
  hesitationTimeMs?: number;       // 首次选择前的犹豫时间(ms)
  firstOption?: string;            // 首次选择的选项

  // —— 自适应算法过程字段（阶段二新增，用于调试/分析）——
  errorGene?: ErrorGeneCategory;   // 诊断出的错误基因
  errorGeneConfidence?: number;    // 错误基因置信度 0-1
  rootCauseNodeId?: string;        // 溯源到的根因知识点ID
  rootCauseConfidence?: number;    // 根因溯源置信度
  qFactorBreakdown?: {             // q值各因子分项得分
    base: number;
    speed: number;
    stability: number;
    confidence: number;
    errorPenalty: number;
    dDayBonus: number;
    qFinal: number;
  };
  intervalBase?: number;           // 修正前间隔(天)
  intervalFinal?: number;          // 修正后间隔(天)
  urgencyMultiplier?: number;      // 考期紧迫系数
  errorCompression?: number;       // 错因压缩系数
  difficultyAtAnswer?: 'easy' | 'medium' | 'hard'; // 答题时难度

  // —— 同步 outbox 状态 ——
  // undefined 视为 synced;新建记录固定 'pending',由 practiceSync 统一分批上报
  syncStatus?: 'pending' | 'synced' | 'failed';

  // —— 闪卡复习历史（就地追加，仅本地追溯 SM-2 状态演变；非索引字段，无需 schema 版本）——
  reviewHistory?: { at: number; quality: SM2Quality; interval: number }[];
}

export interface AnswerBehaviorSignals {
  responseTimeMs: number;
  optionChangeCount: number;
  hesitationTimeMs: number;
  firstOption?: string;
}

export type MasteryLevel = 'new' | 'failing' | 'struggling' | 'learning' | 'mastered';

export type QuestionMarkType = 'bookmark' | 'marked';

export interface QuestionMark {
  id: string;                    // `${userId}-${questionId}-${type}`
  questionId: string;
  userId: string;
  type: QuestionMarkType;        // 'bookmark' = 收藏, 'marked' = 标记
  subject: string;
  chapter?: string;
  createdAt: number;
  // 跨端同步（entitySync outbox）：标记不可变，版本戳复用 createdAt
  syncStatus?: 'pending' | 'synced' | 'failed';
}

export interface SubjectConfig {
  id: string;
  name: string;
  shortName: string;
  category: string;
  icon: string;
  gradient: string;
  description: string;
  tags: string[];
  textbooks: KnowledgeEntry[];
  knowledgeTree: KnowledgeNode[];
}

export interface KnowledgeNode {
  id: string;
  subject: string;
  label: string;
  parentId: string | null;
  level: number;
  chapter?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  prerequisites: string[];
  relatedQuestions: string[];
}

export interface KnowledgeProgress {
  id: string;
  subjectId: string;
  nodeId: string;
  userId: string;
  mastery: number;
  practiceCount: number;
  correctCount: number;
  lastPracticedAt?: number;
  aiQueried: boolean;
}

// ==================== 应用设置 ====================

export type AIProvider = 'claude' | 'openai' | 'custom';
export type CustomApiFormat = 'openai' | 'anthropic';

export interface AppSettings {
  id: string;              // 固定为 'main'
  // BYOK 字段已移除，AI 调用改为后端编排
  // 旧数据保留在 IndexedDB 中但不使用
}

// ==================== AI 错题分析 ====================

export interface AiError {
  id: string;
  question: string;
  userAnswer: string;
  correctAnswer: string;
  explanation?: string;
  errorType: 'concept' | 'calculation' | 'other';
  createdAt: number;
  subject?: string;
  chapter?: string;
  knowledgePoints?: string[];
}

export interface AiSummary {
  id: string;
  content: string;
  generatedAt: number;
  startDate: number;
  endDate: number;
}

// ==================== 学习轮次系统 ====================

export type StudyRound = 'round1' | 'round2' | 'mock-exam';

export interface SubjectProgress {
  id: string;
  userId: string;
  subject: string;
  currentRound: StudyRound;
  chaptersCompleted: string[];
  round1CompletedAt?: number;
  round2CompletedAt?: number;
  mockExamScores: { date: number; score: number; total: number; accuracy: number }[];
  createdAt: number;
  updatedAt: number;
}

// ==================== AI 即时解析缓存 ====================

export interface AiExplanation {
  id: string;
  questionId: string;
  userAnswer?: string;
  explanation: string;
  knowledgePoint: string;
  sources?: string[];        // RAG 引用来源
  rawSources?: RAGSource[]; // 原始来源（含 metadata，用于跳转）
  fromCache?: boolean;
  failed?: boolean;
  createdAt: number;
  expiresAt: number;         // TTL 过期时间戳
}

/** 考研知识库条目 */
export interface KnowledgeEntry {
  id: string;
  subject: string;
  subjectName: string;
  chapter: string;
  title: string;
  content: string;
  summary: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  tags: string[];
  hasQuestions: boolean;
  relatedEntries: string[];
}

// ==================== 错误基因标签体系 ====================

/**
 * 错误基因大类
 * 不是简单的"知识点错了"，而是"为什么会错"
 */
export type ErrorGeneCategory =
  | 'concept-forgotten'      // 概念遗忘：定义/定理/公式没记住
  | 'concept-misunderstood'  // 概念误解：理解有偏差
  | 'application-failure'    // 应用困难：知道概念但不会用
  | 'confusion'              // 混淆：与其他知识点搞混
  | 'misreading'             // 审题不清：读题漏关键信息
  | 'careless'               // 粗心大意：计算错误/笔误
  | 'calculation'            // 计算失误：过程正确但算错
  | 'method'                 // 方法不当：解题方向不对
  | 'time-pressure'          // 时间压力：时间不够
  | 'logic-gap'              // 逻辑跳跃：推理链不完整
  | 'knowledge-gap'          // 知识缺口：前置知识点缺失
  | 'unknown';               // 未知/兜底：无法明确判定

/** 错误基因标签——记录"为什么会错"的根本原因 */
export interface ErrorGeneTag {
  id: string;
  recordId: string;            // 关联的 PracticeRecord id
  category: ErrorGeneCategory; // 错误基因大类
  knowledgePoint: string;      // 具体知识点名称（如"对立统一规律"）
  reason: string;              // 详细错误原因描述
  confidence: number;          // AI 判断置信度 0-1
  suggestion: string;          // 针对性补弱建议
  createdAt: number;
}

// ==================== 漏洞修复闭环系统 ====================

/** 修复阶段 */
export type RepairPhase = 'detected' | 'learning' | 'practicing' | 'reviewing' | 'mastered';

/**
 * 漏洞修复计划
 * 一个知识点 + 一个错误基因 = 一个独立的修复计划
 * 比如"对立统一规律+概念遗忘"和"对立统一规律+混淆"是两个不同的计划
 */
export interface WeaknessPlan {
  id: string;
  userId: string;

  // 核心标识
  subject: string;
  knowledgePoint: string;    // 知识点名称
  errorCategory: ErrorGeneCategory;  // 错误基因

  // 修复状态
  phase: RepairPhase;
  mastery: number;            // 掌握度 0-100
  consecutiveCorrect: number;  // 连续正确次数（用于动态难度）
  consecutiveWrong: number;    // 连续错误次数

  // 关联数据
  recordIds: string[];        // 关联的错题记录 ID
  practiceCount: number;      // 已练习次数
  correctCount: number;       // 正确次数

  // 时间
  detectedAt: number;         // 首次发现时间
  lastPracticedAt: number;    // 最后练习时间
  nextReviewAt: number;       // 下次复习时间
  masteredAt?: number;        // 掌握时间

  // 关联
  linkedTaskIds?: string[];  // 关联任务 ID

  // AI 生成的补弱方案
  learningMaterial?: string;  // 推荐学习的知识点内容
  practiceStrategy?: string;  // 练习策略建议

  // 跨端同步（entitySync outbox；缺省视为已同步的存量行）
  updatedAt?: number;         // 版本戳：LWW 冲突裁决依据（实体级最后修改时间）
  syncStatus?: 'pending' | 'synced' | 'failed';
}

// ==================== 练习会话与动态难度 ====================

/** 练习会话——追踪一次刷题过程中的连续答题情况 */
export interface PracticeSession {
  id: string;
  userId: string;
  subject: string;
  startedAt: number;
  endedAt?: number;
  currentDifficulty: 'easy' | 'medium' | 'hard';
  consecutiveCorrect: number;
  consecutiveWrong: number;
  totalAnswered: number;
  totalCorrect: number;
  questionIds: string[];      // 已答题目 ID 列表
}

// ==================== 题目笔记 ====================

export interface QuestionNote {
  id: string;
  questionId: string;
  userId: string;
  content: string;
  knowledgePoint?: string;
  pdfMaterialId?: string;
  pdfPage?: number;
  createdAt: number;
  updatedAt: number;
  // 跨端同步（entitySync outbox；缺省视为已同步的存量行）
  syncStatus?: 'pending' | 'synced' | 'failed';
}

// ==================== 功能关联链接 ====================

export interface FeatureLink {
  id: string;
  sourceType: string;        // 来源类型，如 'doc' | 'question'
  sourceId: string;          // 来源 ID
  targetPath: string;        // 目标路由路径
  targetLabel?: string;      // 显示标签
  createdAt: number;
}

// ==================== 考研专属题型扩展 ====================

/** 扩展题型：支持考研特有题型 */
export type ExamQuestionType = 'single-choice' | 'multi-choice' | 'judgment' | 'fill-blank' | 'short-answer' | 'essay' | 'reading-comp' | 'math-problem' | 'translation' | 'writing' | 'match';

/** 扩展题目类型：考研上下文 */
export interface ExamQuestion extends PracticeQuestion {
  examType: ExamQuestionType;
  /** 多选题的正确答案（多选时用逗号分隔，如 "A,B,C"） */
  multiAnswers?: string;
  /** 题目分值 */
  score?: number;
  /** 所属考纲章节路径 */
  syllabusPath?: string[];
  /** 历年真题出题频率 */
  examFrequency?: 'high' | 'medium' | 'low';
  /** 考研政治：材料题的材料内容 */
  material?: string;
  /** 英语阅读：文章内容 */
  passage?: string;
  /** 数学：计算步骤参考 */
  steps?: string[];
}

// ==================== SM-2 间隔重复算法 ====================

/** SM-2 复习质量评分 0-5 */
export type SM2Quality = 0 | 1 | 2 | 3 | 4 | 5;

/** SM-2 单题复习状态 */
export interface SM2Progress {
  questionId: string;
  efFactor: number;       // EF 因子，初始 2.5，最低 1.3
  interval: number;       // 当前间隔天数
  repetitions: number;    // 连续正确次数（quality >= 3）
  nextReviewAt: number;   // 下次复习时间戳 ms
  lastReviewAt: number;   // 上次复习时间戳 ms
  lastQuality: SM2Quality;
}

/** 签到日历条目 */
export interface CheckinDay {
  id: string;             // `${userId}-${YYYY-MM-DD}`
  userId: string;
  date: string;           // YYYY-MM-DD
  timestamp: number;      // 当天签到时间戳 ms
  questionCount: number;  // 当天答题数
  correctCount: number;   // 当天正确数
}

/** PDF 批注类型 */
export interface PDFAnnotation {
  id?: number;
  userId: string;
  materialId: string;
  page: number;
  type: 'highlight' | 'note' | 'bookmark';
  color?: string;
  text?: string;
  selectedText?: string;
  comment?: string;
  position?: { x: number; y: number; width: number; height: number };
  createdAt: number;
}

// ==================== 刷题偏好 ====================

export type PracticeModePreference = 'exam' | 'study';

export type ExplanationDisplay = 'after-submit' | 'always-expand' | 'always-collapse';

export interface PracticePreference {
  mode: PracticeModePreference;
  explanationDisplay: ExplanationDisplay;
}

/** 离开页面后可恢复的最近一次练习结果快照 */
export interface LastSessionSnapshot {
  mode: string | null;
  subject: string | null;
  chapter: string | null;
  questions: PracticeQuestion[];
  /**
   * 轻量结果条目：不内嵌完整 question 对象（题目已在 questions 数组中，
   * 内嵌会让同一题目存两份，大题库快照超出 localStorage 配额被静默丢弃）。
   * questionId 用于恢复时从 questions 数组关联回原题。
   */
  results: Record<string, { questionId: string; userAnswer: string; isCorrect: boolean; answeredAt: number }>;
  finishedAt: number;
  examElapsed: number;
}

// ==================== Bug 反馈 ====================

export interface BugFeedback {
  id: number;
  user_id: number;
  username: string;
  content: string;
  created_at: string;  // ISO 8601
}

export interface FeedbackListResponse {
  items: BugFeedback[];
  total: number;
  page: number;
  pageSize: number;
}

export type FeedbackTimeRange = 'today' | '7d' | '30d' | 'all';

// ==================== 前端错误上报 ====================

export type ErrorReportKind = 'window-error' | 'unhandledrejection' | 'errorboundary' | 'server-error';

export interface AdminErrorReport {
  id: number;
  user_id: number | null;
  username: string | null;
  kind: ErrorReportKind;
  message: string;
  stack: string | null;
  page_url: string | null;
  user_agent: string | null;
  app_version: string | null;
  created_at: string | null;  // ISO 8601
}

export interface ErrorReportListResponse {
  items: AdminErrorReport[];
  total: number;
  page: number;
  pageSize: number;
}

// ==================== 管理后台：用户管理 / 审计日志 ====================

export interface AdminUserRow {
  id: number;
  username: string;
  nickname: string | null;
  is_admin: boolean;
  is_active: boolean;
  created_at: string | null;  // ISO 8601
}

export interface AdminUserListResponse {
  users: AdminUserRow[];
  total: number;
}

export interface AdminAuditLogRow {
  id: number;
  admin_username: string;
  action: string;
  target_type: string;
  target_id: string;
  detail: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string | null;  // ISO 8601
}

export interface AdminAuditLogListResponse {
  logs: AdminAuditLogRow[];
  total: number;
}

/** 管理后台知识节点（服务端 knowledge_nodes 表；与前端静态知识树 KnowledgeNode 是两套结构） */
export interface AdminKnowledgeNodeRow {
  id: string;                 // node_id，全局唯一
  subject: string;
  label: string;
  parent_id: string | null;
  level: number;
  chapter: string | null;
}

// ==================== 阶段二：自适应学习算法类型 ====================

/** 考期上下文 */
export interface ExamContext {
  examDate?: number;   // 用户设置的考试日期时间戳(ms)，undefined表示未设置
  dDay: number;        // 距考试天数（自动计算，未设置时为Infinity）
}

/** 错误诊断结果 */
export interface ErrorDiagnosisResult {
  category: ErrorGeneCategory;
  confidence: number;       // 0-1
  needsLLM: boolean;        // 是否需要LLM兜底诊断
  reason: string;           // 判定原因（可展示给用户）
}

/** 根因溯源结果 */
export interface RootCauseResult {
  rootCauseNodeId: string;
  confidence: number;
  propagationPath: string[];  // 从根因到当前错题点的传播链
  depthReached: number;
}

/** 算法诊断完整结果（B模块输出） */
export interface AdaptiveDiagnosis {
  errorGene: ErrorGeneCategory;
  errorGeneConfidence: number;
  needsLLM: boolean;
  rootCauseNodeId: string;
  rootCauseConfidence: number;
  propagationPath: string[];
}

/** q值计算分项 */
export interface QFactorBreakdown {
  base: number;
  speed: number;
  stability: number;
  confidence: number;
  errorPenalty: number;
  dDayBonus: number;
  qFinal: number;
}

/** 间隔修正结果 */
export interface IntervalAdjustment {
  intervalBase: number;       // SM-2原始间隔(天)
  intervalFinal: number;      // 修正后间隔(天)
  urgencyMultiplier: number;  // 考期紧迫系数
  errorCompression: number;   // 错因压缩系数
}

/** 难度匹配结果 */
export interface DifficultySelection {
  userAbility: number;          // 用户当前能力估计 0-2
  targetDifficulty: number;     // 目标难度数值 0-2
  targetDifficultyLabel: 'easy' | 'medium' | 'hard';
  reason: string;               // 选题原因（可展示）
}

/** 每日推题队列项 */
export interface DailyQueueItem {
  type: 'due-review' | 'weak-new' | 'warmup';
  nodeId: string;
  questionId?: string;
  priority: number;
  reason: string;
}

// ==================== 教材阅读 ====================

export interface ChapterNode {
  id: string;          // 来自 knowledge_tags.json 的 tag id，如 "ds-1.1-concept"
  label: string;       // 知识点显示名
  section: string;     // 章节号，如 "1.1"
  sectionName: string; // 章节中文名
  keywords: string[];
  level: number;       // 0=章, 1=节
  chapterNum: number;  // 主章号，如 1
}

export interface TextbookChunk {
  id: string;
  text: string;
  section: string;
  section_name: string;
  node_id: string;
}

export interface TextbookByNodeResponse {
  chunks: TextbookChunk[];
  total: number;
  has_more: boolean;
  node_id: string;
}

export interface ChapterProgress {
  id: string;          // `${userId}:${subjectId}:${nodeId}`
  userId: string;
  subjectId: string;
  nodeId: string;
  status: 'not-started' | 'reading' | 'completed';
  lastReadAt: number;
  readingMs: number;
  scrollPosition: number;
  createdAt: number;
  updatedAt: number;
}

export interface TextbookCacheEntry {
  nodeId: string;       // 主键
  subject: string;
  response: TextbookByNodeResponse;
  fetchedAt: number;
}
