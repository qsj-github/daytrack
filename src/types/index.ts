// ==================== 用户认证系统 ====================

export type UserRole = 'admin' | 'user';

export interface User {
  id: string;              // uuid
  username: string;        // 登录用户名，唯一
  passwordHash: string;    // SHA-256 哈希
  role: UserRole;          // 角色
  nickname: string;        // 显示昵称
  avatar: string;          // 头像 emoji
  createdAt: number;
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
export type PageType = 'journal' | 'doc';

// 页面接口（元数据）
export interface Page {
  id: string;              // uuid
  title: string;           // 页面标题
  type: PageType;          // 日志类型 / 文档类型
  parentId: string | null; // 父页面 ID，null 表示根页面（最多 2 层嵌套）
  taskId: string | null;   // 可选关联的任务 ID（仅 doc 类型）
  date: string | null;     // 仅 journal 类型，格式 YYYY-MM-DD
  tags: string[];          // ← 新增：标签数组（存 tag id）
  createdAt: number;
  updatedAt: number;
}

// 日志页面内容接口
export interface JournalPageContent {
  id: string;        // 关联 pages.id
  blocks: object[];  // BlockNote JSON
}

// 文档页面内容接口
export interface DocPageContent {
  id: string;        // 关联 pages.id
  blocks: object[];  // BlockNote JSON
}

// 兼容旧接口（迁移期间保留）
export interface JournalPage {
  id: string;       // uuid
  date: string;     // YYYY-MM-DD，唯一索引
  blocks: object[]; // BlockNote JSON 格式
  createdAt: number;
  updatedAt: number;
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

// ==================== 经验值系统 ====================

export type XPSource = 'study-time' | 'ai-summary' | 'ai-practice' | 'path-complete' | 'streak-bonus' | 'daily-bonus';

export interface XPRecord {
  id?: number;  
  source: XPSource;
  amount: number;
  earnedAt: number;
  description: string;
}

export interface UserProfile {
  id: string;              // 固定为 'main'
  totalXP: number;
  currentLevel: number;
  streakDays: number;
  lastStudyDate: string;   // YYYY-MM-DD
  membership: 'free' | 'pro';  // 会员等级
}

// ==================== 练习题系统 ====================

export type QuestionType = 'choice' | 'multi-choice' | 'fill-blank' | 'short-answer' | 'judgment' | 'essay' | 'reading-comp' | 'math-problem';
export type QuestionSource = 'textbook' | 'exam' | 'ai';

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
}

export type QuestionMarkType = 'bookmark' | 'marked';

export interface QuestionMark {
  id: string;                    // `${userId}-${questionId}-${type}`
  questionId: string;
  userId: string;
  type: QuestionMarkType;        // 'bookmark' = 收藏, 'marked' = 标记
  subject: string;
  chapter?: string;
  createdAt: number;
}

export interface PracticeSet {
  id: string;
  materialId: string;
  questions: PracticeQuestion[];
  createdAt: number;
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
  aiProvider: AIProvider;
  aiApiKey: string;
  aiCustomBaseUrl?: string;
  aiCustomFormat?: CustomApiFormat;  // 自定义网关的 API 格式
  aiModel?: string;
  corsProxyUrl?: string;   // CORS 代理地址
  useCorsProxy?: boolean;  // 是否强制使用 CORS 代理
  siliconFlowApiKey?: string;  // 硅基流动 BGE-M3 Embedding API Key（免费额度 2000次/天）
  deepseekApiKey?: string;     // DeepSeek Chat API Key（性价比最高的中文 LLM）
  embeddingApiUrl?: string;    // 自定义 Embedding API 地址
  embeddingApiKey?: string;    // 自定义 Embedding API Key
  embeddingModel?: string;     // 自定义 Embedding 模型名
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
  mockExamScores: Array<{ date: number; score: number; total: number; accuracy: number }>;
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
  createdAt: number;
}

// ==================== 页面模板 ====================
export interface PageTemplate {
  id: string;
  name: string;
  description: string;
  blocks: object[];
}

// 预设模板
export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    id: 'note',
    name: '笔记',
    description: '从空白开始记录',
    blocks: [],
  },
  {
    id: 'note-with-structure',
    name: '结构化笔记',
    description: '带基础结构的笔记模板',
    blocks: [
      { type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: '笔记标题', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '日期：', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '要点', styles: {} }] },
      { type: 'bulletListItem', content: [{ type: 'text', text: '要点 1', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '内容', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '总结', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '', styles: {} }] },
    ],
  },
];

// ==================== RAG 知识库系统 ====================

/**
 * 嵌入向量缓存
 * 存 AI API 生成的文本向量，用于语义检索
 * id 格式: "material:{id}" | "knowledge:{id}"
 */
export interface EmbeddingCache {
  id: string;
  sourceType: 'material' | 'knowledge' | 'question';
  sourceId: string;
  title: string;
  content: string;
  embedding: number[];
  createdAt: number;
  updatedAt: number;
}

/** RAG 对话消息 */
export interface RagMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: RagSource[];
  createdAt: number;
}

/** 引用来源，标记 AI 回答引用了哪些知识库条目 */
export interface RagSource {
  sourceType: EmbeddingCache['sourceType'];
  sourceId: string;
  title: string;
  relevance: number;
  excerpt: string;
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

/** 每日 RAG 使用配额 */
export interface RagDailyQuota {
  date: string;
  usedCount: number;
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
  | 'logic-gap';             // 逻辑跳跃：推理链不完整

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

/** 错误基因的 UI 展示配置 */
export const ERROR_GENE_META: Record<ErrorGeneCategory, {
  label: string;
  icon: string;
  color: string;
  bgColor: string;
  shortSuggestion: string;
}> = {
  'concept-forgotten': {
    label: '概念遗忘',
    icon: '🧠',
    color: 'text-red-600',
    bgColor: 'bg-red-50 dark:bg-red-900/20',
    shortSuggestion: '回归教材，重点复习定义和定理',
  },
  'concept-misunderstood': {
    label: '概念误解',
    icon: '🤔',
    color: 'text-orange-600',
    bgColor: 'bg-orange-50 dark:bg-orange-900/20',
    shortSuggestion: '对比正反例，纠正理解偏差',
  },
  'application-failure': {
    label: '应用困难',
    icon: '🔧',
    color: 'text-yellow-600',
    bgColor: 'bg-yellow-50 dark:bg-yellow-900/20',
    shortSuggestion: '多做同类题，掌握解题套路',
  },
  'confusion': {
    label: '知识混淆',
    icon: '🔄',
    color: 'text-purple-600',
    bgColor: 'bg-purple-50 dark:bg-purple-900/20',
    shortSuggestion: '画对比表格，理清区别联系',
  },
  'misreading': {
    label: '审题不清',
    icon: '👁️',
    color: 'text-sky-600',
    bgColor: 'bg-sky-50 dark:bg-sky-900/20',
    shortSuggestion: '养成圈画关键词的读题习惯',
  },
  'careless': {
    label: '粗心大意',
    icon: '😅',
    color: 'text-teal-600',
    bgColor: 'bg-teal-50 dark:bg-teal-900/20',
    shortSuggestion: '放慢节奏，答完检查一遍',
  },
  'calculation': {
    label: '计算失误',
    icon: '🔢',
    color: 'text-rose-600',
    bgColor: 'bg-rose-50 dark:bg-rose-900/20',
    shortSuggestion: '强化心算+草稿纸规范训练',
  },
  'method': {
    label: '方法不当',
    icon: '📐',
    color: 'text-indigo-600',
    bgColor: 'bg-indigo-50 dark:bg-indigo-900/20',
    shortSuggestion: '总结各类题型的标准解法',
  },
  'time-pressure': {
    label: '时间压力',
    icon: '⏰',
    color: 'text-amber-600',
    bgColor: 'bg-amber-50 dark:bg-amber-900/20',
    shortSuggestion: '限时训练，合理分配答题时间',
  },
  'logic-gap': {
    label: '逻辑跳跃',
    icon: '🧩',
    color: 'text-violet-600',
    bgColor: 'bg-violet-50 dark:bg-violet-900/20',
    shortSuggestion: '分步骤推导，写出完整推理链',
  },
};

// ==================== 漏洞修复闭环系统 ====================

/** 修复阶段 */
export type RepairPhase = 'detected' | 'learning' | 'practicing' | 'reviewing' | 'mastered';

/** 修复阶段元信息 */
export const REPAIR_PHASE_META: Record<RepairPhase, {
  label: string;
  icon: string;
  color: string;
  order: number;
}> = {
  detected:    { label: '已发现',     icon: '🔍', color: 'text-gray-500',     order: 0 },
  learning:    { label: '学习中',     icon: '📖', color: 'text-blue-500',     order: 1 },
  practicing:  { label: '练习中',     icon: '✏️', color: 'text-yellow-500',   order: 2 },
  reviewing:   { label: '复习中',     icon: '🔄', color: 'text-purple-500',   order: 3 },
  mastered:    { label: '已掌握',     icon: '✅', color: 'text-green-500',    order: 4 },
};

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
}

// ==================== 功能关联链接 ====================

export interface FeatureLink {
  id: string;
  sourceType: string;        // 来源类型，如 'journal' | 'doc' | 'question'
  sourceId: string;          // 来源 ID
  targetPath: string;        // 目标路由路径
  targetLabel?: string;      // 显示标签
  createdAt: number;
}

// ==================== 考研专属题型扩展 ====================

/** 扩展题型：支持考研特有题型 */
export type ExamQuestionType = 'single-choice' | 'multi-choice' | 'judgment' | 'fill-blank' | 'short-answer' | 'essay' | 'reading-comp' | 'math-problem';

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
