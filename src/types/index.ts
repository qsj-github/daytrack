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
