/**
 * CalendarPage — 学习日历
 * 月度视图展示复习计划、任务、签到等事件
 */
import { useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from 'lucide-react';
import { cn } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { getCalendarEvents, groupEventsByDate, type CalendarEvent, type CalendarEventType } from '@/services/calendarService';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

const EVENT_COLORS: Record<CalendarEventType, { bg: string; text: string; dot: string }> = {
  review:    { bg: 'bg-blue-50 dark:bg-blue-900/20',   text: 'text-blue-700 dark:text-blue-300',   dot: 'bg-blue-500' },
  weakness:  { bg: 'bg-amber-50 dark:bg-amber-900/20',  text: 'text-amber-700 dark:text-amber-300',  dot: 'bg-amber-500' },
  task:      { bg: 'bg-purple-50 dark:bg-purple-900/20', text: 'text-purple-700 dark:text-purple-300', dot: 'bg-purple-500' },
  'mock-exam': { bg: 'bg-red-50 dark:bg-red-900/20',   text: 'text-red-700 dark:text-red-300',     dot: 'bg-red-500' },
  checkin:   { bg: 'bg-green-50 dark:bg-green-900/20',  text: 'text-green-700 dark:text-green-300',  dot: 'bg-green-500' },
};

const EVENT_LABELS: Record<CalendarEventType, string> = {
  review: '复习',
  weakness: '补弱',
  task: '任务',
  'mock-exam': '模考',
  checkin: '签到',
};

export default function CalendarPage() {
  const { currentUser } = useAuthStore();
  const userId = currentUser?.id ?? '';

  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth() + 1;

  // 本月日期范围
  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  useEffect(() => {
    if (!userId) return;
    setIsLoading(true);
    getCalendarEvents(userId, monthStart, monthEnd)
      .then(setEvents)
      .finally(() => setIsLoading(false));
  }, [userId, monthStart, monthEnd]);

  const eventsByDate = groupEventsByDate(events);

  const handlePrev = useCallback(() => {
    setCurrentDate(d => new Date(d.getFullYear(), d.getMonth() - 1, 1));
    setSelectedDate(null);
  }, []);

  const handleNext = useCallback(() => {
    setCurrentDate(d => new Date(d.getFullYear(), d.getMonth() + 1, 1));
    setSelectedDate(null);
  }, []);

  const handleToday = useCallback(() => {
    setCurrentDate(new Date());
    setSelectedDate(todayStr);
  }, [todayStr]);

  // 日历网格
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
  const cells: Array<{ day: number; dateStr: string; isCurrentMonth: boolean }> = [];

  // 上月补位
  const prevMonthDays = new Date(year, month - 1, 0).getDate();
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const m = month === 1 ? 12 : month - 1;
    const y = month === 1 ? year - 1 : year;
    cells.push({ day: d, dateStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, isCurrentMonth: false });
  }

  // 本月
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, dateStr: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`, isCurrentMonth: true });
  }

  // 下月补位
  const remaining = 42 - cells.length;
  for (let d = 1; d <= remaining; d++) {
    const m = month === 12 ? 1 : month + 1;
    const y = month === 12 ? year + 1 : year;
    cells.push({ day: d, dateStr: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, isCurrentMonth: false });
  }

  const selectedEvents = selectedDate ? (eventsByDate.get(selectedDate) ?? []) : [];

  if (!userId) {
    return (
      <div className="flex items-center justify-center h-[60vh] text-gray-400">
        请先登录
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 标题栏 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-5 h-5 text-sky-500" />
          <h1 className="text-xl font-bold">学习日历</h1>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handlePrev} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-hover)] transition-colors">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button onClick={handleToday} className="px-3 py-1 text-xs rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-900/20 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-900/30 transition-colors">
            今天
          </button>
          <button onClick={handleNext} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-hover)] transition-colors">
            <ChevronRight className="w-4 h-4" />
          </button>
          <span className="text-sm font-medium ml-2">{year} 年 {month} 月</span>
        </div>
      </div>

      {/* 图例 */}
      <div className="flex flex-wrap gap-3 text-xs">
        {(Object.keys(EVENT_COLORS) as CalendarEventType[]).map(type => (
          <div key={type} className="flex items-center gap-1.5">
            <span className={cn('w-2 h-2 rounded-full', EVENT_COLORS[type].dot)} />
            <span className="text-gray-500">{EVENT_LABELS[type]}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* 日历网格 */}
        <div className="lg:col-span-3 bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-4">
          {isLoading ? (
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-sky-500" />
            </div>
          ) : (
            <>
              {/* 星期头 */}
              <div className="grid grid-cols-7 mb-2">
                {WEEKDAYS.map(w => (
                  <div key={w} className="text-center text-xs text-gray-400 py-1">{w}</div>
                ))}
              </div>

              {/* 日期格子 */}
              <div className="grid grid-cols-7 gap-px">
                {cells.map(cell => {
                  const dayEvents = eventsByDate.get(cell.dateStr) ?? [];
                  const isSelected = cell.dateStr === selectedDate;
                  const isToday = cell.dateStr === todayStr;

                  return (
                    <button
                      key={cell.dateStr}
                      onClick={() => setSelectedDate(cell.dateStr)}
                      className={cn(
                        'relative flex flex-col items-center py-2 min-h-[72px] rounded-lg transition-colors text-sm',
                        !cell.isCurrentMonth && 'opacity-30',
                        isSelected && 'bg-sky-50 dark:bg-sky-900/20 ring-1 ring-sky-300 dark:ring-sky-700',
                        !isSelected && 'hover:bg-[var(--color-surface-hover)]',
                      )}
                    >
                      <span className={cn(
                        'w-7 h-7 flex items-center justify-center rounded-full text-xs',
                        isToday && 'bg-sky-500 text-white font-bold',
                        !isToday && 'text-gray-700 dark:text-gray-300',
                      )}>
                        {cell.day}
                      </span>

                      {/* 事件指示点 */}
                      {dayEvents.length > 0 && (
                        <div className="flex gap-0.5 mt-1 flex-wrap justify-center">
                          {dayEvents.slice(0, 3).map(e => (
                            <span key={e.id} className={cn('w-1.5 h-1.5 rounded-full', EVENT_COLORS[e.type].dot)} />
                          ))}
                          {dayEvents.length > 3 && (
                            <span className="text-[10px] text-gray-400">+{dayEvents.length - 3}</span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* 事件详情面板 */}
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-4">
          <h3 className="text-sm font-medium mb-3">
            {selectedDate ? `${selectedDate} 的事件` : '选择日期查看事件'}
          </h3>

          {selectedDate && selectedEvents.length === 0 && (
            <p className="text-xs text-gray-400">该日暂无安排</p>
          )}

          <div className="space-y-2">
            {selectedEvents.map(e => (
              <div
                key={e.id}
                className={cn(
                  'px-3 py-2 rounded-lg text-xs',
                  EVENT_COLORS[e.type].bg,
                  EVENT_COLORS[e.type].text,
                )}
              >
                <div className="font-medium">{e.title}</div>
                {e.subject && <div className="mt-0.5 opacity-70">{e.subject}</div>}
                {e.type === 'weakness' && e.meta && (
                  <div className="mt-0.5 opacity-70">
                    掌握度 {e.meta.mastery as number}% · {(e.meta.phase as string) ?? ''}
                  </div>
                )}
                {e.type === 'task' && e.meta && (
                  <div className="mt-0.5 opacity-70">
                    {e.meta.status === 'done' ? '✅ 已完成' : e.meta.status === 'in-progress' ? '🔄 进行中' : '📋 待办'}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 统计 */}
          {selectedDate && selectedEvents.length > 0 && (
            <div className="mt-4 pt-3 border-t border-[var(--color-hairline)]">
              <div className="text-xs text-gray-500">
                共 {selectedEvents.length} 项
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
