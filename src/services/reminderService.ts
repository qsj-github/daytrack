/**
 * 复习提醒服务
 * 基于 SM-2 nextReviewAt 生成浏览器通知 + 应用内提醒
 */
import { db } from '@/lib/db';

export interface Reminder {
  id: string;
  type: 'review' | 'weakness' | 'task';
  title: string;
  body: string;
  date: string;       // YYYY-MM-DD
  questionId?: string;
  planId?: string;
  taskId?: string;
}

/**
 * 请求浏览器通知权限
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!('Notification' in window)) return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.requestPermission();
}

/**
 * 发送浏览器通知
 */
export function sendBrowserNotification(title: string, body: string, tag?: string): void {
  // 与 requestNotificationPermission 一致：Notification API 不存在时直接跳过，避免启动时抛错
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  new Notification(title, {
    body,
    tag: tag ?? 'daytrack-reminder',
    icon: '/favicon.ico',
  });
}

/**
 * 获取今日待复习提醒
 */
export async function getTodayReminders(userId: string): Promise<Reminder[]> {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = formatDate(tomorrow);

  const reminders: Reminder[] = [];

  // SM-2 复习到期
  const dueRecords = await db.practiceRecords
    .where('userId').equals(userId)
    .filter(r => {
      if (!r.nextReviewAt) return false;
      const d = formatDate(new Date(r.nextReviewAt));
      return d <= tomorrowStr;
    })
    .limit(20)
    .toArray();

  for (const r of dueRecords) {
    // 上面 filter 已保证 nextReviewAt 存在，此处守卫仅为类型收窄
    const nextReviewAt = r.nextReviewAt;
    if (!nextReviewAt) continue;
    reminders.push({
      id: `review-${r.id}`,
      type: 'review',
      title: '间隔复习提醒',
      body: `有一道题目等待复习 (${r.subject ?? '未知科目'})`,
      date: formatDate(new Date(nextReviewAt)),
      questionId: r.questionId,
    });
  }

  // 薄弱计划复习到期
  const duePlans = await db.weakPlans
    .where('userId').equals(userId)
    .filter(p => {
      if (!p.nextReviewAt) return false;
      const d = formatDate(new Date(p.nextReviewAt));
      return d <= tomorrowStr;
    })
    .limit(20)
    .toArray();

  for (const p of duePlans) {
    reminders.push({
      id: `weakness-${p.id}`,
      type: 'weakness',
      title: '补弱复习提醒',
      body: `${p.knowledgePoint} 掌握度 ${p.mastery}%，建议复习`,
      date: formatDate(new Date(p.nextReviewAt)),
      planId: p.id,
    });
  }

  // 任务到期提醒（dueDate 为 YYYY-MM-DD 字符串，直接字典序比较）
  const dueTasks = await db.tasks
    .filter(t => {
      if (!t.dueDate || t.status === 'done') return false;
      return t.dueDate <= tomorrowStr;
    })
    .limit(20)
    .toArray();

  for (const t of dueTasks) {
    if (!t.dueDate) continue; // 守卫仅为类型收窄
    reminders.push({
      id: `task-${t.id}`,
      type: 'task',
      title: '任务到期提醒',
      body: `"${t.title}" 已到期，记得处理`,
      date: t.dueDate,
      taskId: t.id,
    });
  }

  // 按日期排序
  reminders.sort((a, b) => a.date.localeCompare(b.date));

  return reminders;
}

/**
 * 检查并发送今日提醒（应用启动时调用）
 */
export async function checkAndNotify(userId: string): Promise<Reminder[]> {
  const reminders = await getTodayReminders(userId);

  if (reminders.length > 0 && 'Notification' in window && Notification.permission === 'granted') {
    const todayStr = formatDate(new Date());
    const todayReminders = reminders.filter(r => r.date <= todayStr);
    if (todayReminders.length > 0) {
      const dueTaskCount = todayReminders.filter(r => r.type === 'task').length;
      const reviewCount = todayReminders.length - dueTaskCount;
      const body = reviewCount > 0 && dueTaskCount > 0
        ? `你有 ${reviewCount} 项待复习内容与 ${dueTaskCount} 项到期任务`
        : dueTaskCount > 0
          ? `你有 ${dueTaskCount} 项到期任务`
          : `你有 ${reviewCount} 项待复习内容`;
      sendBrowserNotification(
        'DayTrack 复习提醒',
        body,
        'daytrack-daily-review',
      );
    }
  }

  return reminders;
}

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
