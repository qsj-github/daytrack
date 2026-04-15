import { LucideIcon, BookOpen, Briefcase, Play, Dumbbell, Coffee, MoreHorizontal } from 'lucide-react';

// 行为分类
export type CategoryType = 'study' | 'work' | 'entertainment' | 'exercise' | 'rest' | 'other';

export interface CategoryInfo {
  type: CategoryType;
  label: string;
  icon: LucideIcon;
  color: string; // Tailwind class
}

export const CATEGORIES: Record<CategoryType, CategoryInfo> = {
  study: { type: 'study', label: '学习', icon: BookOpen, color: 'text-blue-600 bg-blue-50' },
  work: { type: 'work', label: '工作', icon: Briefcase, color: 'text-indigo-600 bg-indigo-50' },
  entertainment: { type: 'entertainment', label: '娱乐', icon: Play, color: 'text-pink-600 bg-pink-50' },
  exercise: { type: 'exercise', label: '运动', icon: Dumbbell, color: 'text-green-600 bg-green-50' },
  rest: { type: 'rest', label: '休息', icon: Coffee, color: 'text-orange-600 bg-orange-50' },
  other: { type: 'other', label: '其他', icon: MoreHorizontal, color: 'text-gray-600 bg-gray-50' },
};

// 行为记录接口
export interface ActivityRecord {
  id?: number;
  category: CategoryType;
  startTime: Date;
  endTime?: Date;
  description?: string;
  tags?: string[];
}

// 番茄钟状态
export type PomodoroStatus = 'idle' | 'focus' | 'shortBreak' | 'longBreak';

// 番茄钟配置
export interface PomodoroSettings {
  focusTime: number; // 分钟
  shortBreakTime: number;
  longBreakTime: number;
  sessionsUntilLongBreak: number;
}

// 习惯记录接口
export interface HabitRecord {
  id?: number;
  name: string;
  targetCount: number; // 每日目标次数/时长
  completedCount: number;
  streak: number; // 连续打卡天数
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

// 页面模板
export interface PageTemplate {
  id: string;
  name: string;
  description: string;
  blocks: object[];
}

// 预设模板
export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    id: 'blank',
    name: '空白文档',
    description: '从空白开始',
    blocks: [],
  },
  {
    id: 'meeting',
    name: '会议记录',
    description: '记录会议要点和行动项',
    blocks: [
      { type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: '会议记录', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '日期：', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '参会人：', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '会议议题', styles: {} }] },
      { type: 'bulletListItem', content: [{ type: 'text', text: '议题 1', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '讨论内容', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '行动项', styles: {} }] },
      { type: 'checkListItem', content: [{ type: 'text', text: '待办事项', styles: {} }], props: { checked: false } },
    ],
  },
  {
    id: 'weekly',
    name: '周复盘',
    description: '每周总结与反思',
    blocks: [
      { type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: '周复盘', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '本周时间：', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '本周完成', styles: {} }] },
      { type: 'bulletListItem', content: [{ type: 'text', text: '完成事项 1', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '本周收获', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '待改进', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '下周计划', styles: {} }] },
      { type: 'bulletListItem', content: [{ type: 'text', text: '计划事项 1', styles: {} }] },
    ],
  },
  {
    id: 'project',
    name: '项目计划',
    description: '项目规划与追踪',
    blocks: [
      { type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: '项目计划', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '项目名称：', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '负责人：', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '项目背景', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '目标', styles: {} }] },
      { type: 'bulletListItem', content: [{ type: 'text', text: '目标 1', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '里程碑', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '- [ ] 里程碑 1', styles: {} }] },
      { type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: '资源需求', styles: {} }] },
      { type: 'paragraph', content: [{ type: 'text', text: '', styles: {} }] },
    ],
  },
];
