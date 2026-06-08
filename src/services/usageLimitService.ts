/**
 * 用量限制服务
 * 免费用户 AI 功能每日限额，付费用户无限制
 */
import { useAuthStore } from '@/store/useAuthStore';

export type UsageType = 'explanation' | 'question-gen';

interface UsageLimits {
  explanation: number;   // AI 解析每日上限
  'question-gen': number; // AI 出题每日上限
}

const FREE_LIMITS: UsageLimits = {
  explanation: 10,
  'question-gen': 3,
};

const STORAGE_KEY = 'daytrack-usage';

interface UsageRecord {
  date: string;        // YYYY-MM-DD
  explanation: number;
  'question-gen': number;
}

/** 获取今日日期字符串 */
function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 读取今日用量 */
function getTodayUsage(): UsageRecord {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data: UsageRecord = JSON.parse(raw);
      if (data.date === todayStr()) {
        return data;
      }
    }
  } catch { /* ignore */ }
  return { date: todayStr(), explanation: 0, 'question-gen': 0 };
}

/** 保存用量 */
function saveUsage(record: UsageRecord): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
}

/** 获取某功能今日已用次数 */
export function getUsedCount(type: UsageType): number {
  return getTodayUsage()[type];
}

/** 获取某功能今日剩余次数（付费用户返回 Infinity） */
export function getRemainingCount(type: UsageType): number {
  if (useAuthStore.getState().isPaid) {
    return Infinity;
  }
  return Math.max(0, FREE_LIMITS[type] - getUsedCount(type));
}

/** 检查是否还能使用（付费用户始终 true） */
export function canUse(type: UsageType): boolean {
  if (useAuthStore.getState().isPaid) {
    return true;
  }
  return getUsedCount(type) < FREE_LIMITS[type];
}

/** 记录一次使用（返回是否成功，若超限返回 false） */
export function recordUsage(type: UsageType): boolean {
  if (useAuthStore.getState().isPaid) {
    return true; // 付费用户不限
  }
  const usage = getTodayUsage();
  if (usage[type] >= FREE_LIMITS[type]) {
    return false;
  }
  usage[type]++;
  saveUsage(usage);
  return true;
}

/** 获取限额信息（用于 UI 展示） */
export function getLimitInfo(type: UsageType): { used: number; limit: number; isPaid: boolean } {
  const isPaid = useAuthStore.getState().isPaid;
  return {
    used: getUsedCount(type),
    limit: isPaid ? Infinity : FREE_LIMITS[type],
    isPaid,
  };
}

/** 获取免费限额常量 */
export function getFreeLimit(type: UsageType): number {
  return FREE_LIMITS[type];
}
