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
  status: 'todo' | 'in-progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  dueDate: string | null;     // YYYY-MM-DD 格式，可为空
  totalFocusTime: number;     // 累计专注时长，单位：秒
  tags: string[];             // ← 新增：标签数组（存 tag id）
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
  pdfData?: ArrayBuffer;
  tags: string[];          // 标签 ID 数组（复用 tags 表）
  difficulty: MaterialDifficulty;
  status: MaterialStatus;
  learningPathId: string | null;
  order: number;           // 路径内排序
  aiNoteId: string | null; // AI 笔记关联 pages.id
  summary: string;         // AI 摘要
  mermaidCode: string;     // AI 生成的 Mermaid 脑图代码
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

// ==================== 浏览器扩展追踪 ====================

// 网站分类枚举：'study' | 'work' | 'entertainment' | 'social' | 'other'
// 使用 TypeScript 的“字符串字面量联合类型”语法，表示 SiteCategoryType 只能取这五个固定字符串之一
export type SiteCategoryType = 'study' | 'work' | 'entertainment' | 'social' | 'other';
export interface SiteCategory {
  id?: number;
  domain: string;
  category: SiteCategoryType;
}

export interface TrackerSession {
  domain: string;
  duration: number;        // 秒
  timestamp: number;
  isIdle: boolean;
}

// ==================== 练习题系统 ====================

export type QuestionType = 'choice' | 'fill-blank' | 'short-answer';
export type QuestionSource = 'textbook' | 'exam' | 'ai';

export interface PracticeQuestion {
  id: string;
  type: QuestionType;
  question: string;
  options?: string[];        // 选择题选项
  answer: string;            // 正确答案
  explanation?: string;      // 答案解析
  source: QuestionSource;
  sourceLabel?: string;      // "2024 408 真题" / "数据结构 第5章"
  subject: string;
  chapter?: string;
  nodeId?: string;
  difficulty: 'easy' | 'medium' | 'hard';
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
  extensionId?: string;    // 浏览器扩展 ID
  corsProxyUrl?: string;   // CORS 代理地址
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
  sourceType: 'material' | 'knowledge';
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
