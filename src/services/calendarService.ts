/**
 * 学习日历事件数据源
 * 整合 SM-2 复习、薄弱计划、任务、模拟考试等到统一事件流
 */
import { db } from '@/lib/db';

export type CalendarEventType = 'review' | 'weakness' | 'task' | 'mock-exam' | 'checkin';

export interface CalendarEvent {
  id: string;
  type: CalendarEventType;
  title: string;
  date: string;          // YYYY-MM-DD
  time?: string;         // HH:mm (可选，用于排序)
  subject?: string;
  meta?: Record<string, unknown>;
}

/**
 * 获取指定日期范围内的所有日历事件
 */
export async function getCalendarEvents(
  userId: string,
  startDate: string,
  endDate: string,
): Promise<CalendarEvent[]> {
  const events: CalendarEvent[] = [];

  // 1. SM-2 复习提醒（从 practiceRecords 的 nextReviewAt）
  const dueRecords = await db.practiceRecords
    .where('userId').equals(userId)
    .filter(r => {
      if (!r.nextReviewAt) return false;
      const d = formatDate(r.nextReviewAt);
      return d >= startDate && d <= endDate;
    })
    .toArray();

  for (const r of dueRecords) {
    events.push({
      id: `review-${r.id}`,
      type: 'review',
      title: '间隔复习',
      date: formatDate(r.nextReviewAt!),
      subject: r.subject,
      meta: { questionId: r.questionId, recordId: r.id },
    });
  }

  // 2. 薄弱计划复习提醒
  const duePlans = await db.weakPlans
    .where('userId').equals(userId)
    .filter(p => {
      if (!p.nextReviewAt) return false;
      const d = formatDate(p.nextReviewAt);
      return d >= startDate && d <= endDate;
    })
    .toArray();

  for (const p of duePlans) {
    events.push({
      id: `weakness-${p.id}`,
      type: 'weakness',
      title: `补弱: ${p.knowledgePoint}`,
      date: formatDate(p.nextReviewAt),
      subject: p.subject,
      meta: { planId: p.id, phase: p.phase, mastery: p.mastery },
    });
  }

  // 3. 学习任务（有 dueDate 的）
  const tasks = await db.tasks
    .where('userId').equals(userId)
    .filter(t => !!t.dueDate && t.dueDate >= startDate && t.dueDate <= endDate)
    .toArray();

  for (const t of tasks) {
    events.push({
      id: `task-${t.id}`,
      type: 'task',
      title: t.title,
      date: t.dueDate!,
      subject: undefined,
      meta: { status: t.status, priority: t.priority },
    });
  }

  // 4. 签到记录
  const checkins = await db.checkins
    .where('userId').equals(userId)
    .filter(c => c.date >= startDate && c.date <= endDate)
    .toArray();

  for (const c of checkins) {
    events.push({
      id: `checkin-${c.date}`,
      type: 'checkin',
      title: '已签到',
      date: c.date,
    });
  }

  // 按日期+时间排序
  events.sort((a, b) => a.date.localeCompare(b.date));

  return events;
}

/**
 * 按日期分组事件
 */
export function groupEventsByDate(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    const list = map.get(e.date) ?? [];
    list.push(e);
    map.set(e.date, list);
  }
  return map;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
