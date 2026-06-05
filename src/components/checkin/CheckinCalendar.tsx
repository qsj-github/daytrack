/**
 * 签到日历组件
 * 显示月度签到状态，支持翻月
 */
import { useState, useEffect, useCallback } from 'react';
import { cn } from '@/utils/cn';
import { useCheckinStore } from '@/store/useCheckinStore';
import { useAuthStore } from '@/store/useAuthStore';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function CheckinCalendar() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const { checkins, loadCheckins, checkin, isCheckedInToday, getMonthCheckins } = useCheckinStore();
  const { currentUser } = useAuthStore();
  const userId = currentUser?.id ?? '';

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth() + 1;

  useEffect(() => {
    if (userId) loadCheckins(userId);
  }, [userId, loadCheckins]);

  const monthCheckins = getMonthCheckins(year, month);
  const checkinDates = new Set(monthCheckins.map(c => c.date));

  // 获取本月第一天是周几
  const firstDay = new Date(year, month - 1, 1).getDay();
  // 获取本月天数
  const daysInMonth = new Date(year, month, 0).getDate();
  // 获取今天的日期字符串
  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const handlePrev = useCallback(() => {
    setCurrentDate(d => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  }, []);

  const handleNext = useCallback(() => {
    setCurrentDate(d => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  }, []);

  const handleCheckin = useCallback(async () => {
    if (userId) await checkin(userId);
  }, [userId, checkin]);

  const isChecked = isCheckedInToday();

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-hairline)] p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <button onClick={handlePrev} className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <span className="text-sm font-medium">{year}年{month}月</span>
        <button onClick={handleNext} className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-0.5 mb-1">
        {WEEKDAYS.map(d => (
          <div key={d} className="text-center text-xs text-gray-400 py-1">{d}</div>
        ))}
      </div>

      {/* Days grid */}
      <div className="grid grid-cols-7 gap-0.5">
        {/* Empty cells for offset */}
        {Array.from({ length: firstDay }, (_, i) => (
          <div key={`empty-${i}`} />
        ))}
        {/* Day cells */}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const isToday = dateStr === todayStr;
          const checked = checkinDates.has(dateStr);

          return (
            <div
              key={day}
              className={cn(
                'aspect-square flex items-center justify-center rounded-lg text-xs relative',
                isToday && 'ring-1 ring-sky-400',
                checked && 'bg-sky-500/15 text-sky-600 dark:text-sky-400 font-medium',
                !checked && isToday && 'text-sky-600 dark:text-sky-400 font-medium',
                !checked && !isToday && 'text-gray-500',
              )}
            >
              {day}
              {checked && (
                <span className="absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-sky-500" />
              )}
            </div>
          );
        })}
      </div>

      {/* Checkin button */}
      <button
        onClick={handleCheckin}
        disabled={isChecked}
        className={cn(
          'mt-3 w-full py-2 rounded-lg text-sm font-medium transition-all',
          isChecked
            ? 'bg-green-500/10 text-green-600 dark:text-green-400 cursor-default'
            : 'bg-sky-500 text-white hover:bg-sky-600 active:scale-[0.98]'
        )}
      >
        {isChecked ? '✅ 今日已签到' : '📝 立即签到'}
      </button>
    </div>
  );
}
