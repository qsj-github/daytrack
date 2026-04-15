import { useEffect } from 'react';
import { Plus } from 'lucide-react';
import { useActivityStore } from '../store/useActivityStore';
import { usePomodoroStore } from '../store/usePomodoroStore';
import { ActivityItem } from '../components/ActivityItem';
import { ActiveTask } from '../components/ActiveTask';
import { PomodoroTimer } from '../components/PomodoroTimer';
import { CATEGORIES } from '../types';
import { splitTotalMinutes } from '../utils/timeUtils';

export function TodayPage() {
  const { activities, currentActivity, fetchActivities, isLoading, stats } = useActivityStore();
  const { sessionsCompleted } = usePomodoroStore();

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  const { hours, minutes } = splitTotalMinutes(stats.totalMinutes);

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10">
      {/* 左侧：列表与统计 */}
      <div className="lg:col-span-7 space-y-10">
        {/* 统计概览卡片 */}
        <section className="grid grid-cols-3 gap-4">
          {[
            { label: '今日累计', value: `${hours}.${Math.floor(minutes / 6)}`, unit: 'h' },
            { label: '专注番茄', value: sessionsCompleted.toString(), unit: '个' },
            { 
              label: '最高效率', 
              value: stats.totalMinutes > 0 ? Math.round((stats.categoryBreakdown.study + stats.categoryBreakdown.work) / stats.totalMinutes * 100).toString() : '0', 
              unit: '%', 
              color: 'text-green-500 dark:text-green-400' 
            },
          ].map((stat, i) => (
            <div key={i} className="bg-white dark:bg-gray-900 p-5 rounded-3xl shadow-sm border border-gray-100/50 dark:border-gray-800/50 hover:shadow-md dark:hover:bg-gray-800/50 transition-all duration-300">
              <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-1">{stat.label}</p>
              <p className={`text-2xl font-black ${stat.color || 'text-gray-900 dark:text-gray-100'}`}>
                {stat.value}
                <span className="text-xs font-medium text-gray-400 dark:text-gray-500 ml-1">{stat.unit}</span>
              </p>
            </div>
          ))}
        </section>

        {/* 分类时长统计 */}
        <section className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100/50 dark:border-gray-800/50 space-y-4 shadow-sm">
          <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest px-1">时长分布</h3>
          <div className="space-y-4">
            {(Object.keys(CATEGORIES) as Array<keyof typeof CATEGORIES>).map((key) => {
              const cat = CATEGORIES[key];
              const duration = stats.categoryBreakdown[key];
              const percentage = stats.totalMinutes > 0 ? (duration / stats.totalMinutes) * 100 : 0;
              
              if (duration === 0) return null;

              return (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <cat.icon size={14} className={cat.color.split(' ')[0]} />
                      <span className="font-bold text-gray-700 dark:text-gray-300">{cat.label}</span>
                    </div>
                    <span className="font-mono text-gray-500 dark:text-gray-400">{duration} min</span>
                  </div>
                  <div className="h-2 w-full bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div 
                      className={`h-full ${cat.color.split(' ')[1].replace('bg-', 'bg-').replace('50', '500')} rounded-full transition-all duration-1000`} 
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {stats.totalMinutes === 0 && (
              <p className="text-center py-4 text-gray-400 dark:text-gray-600 text-sm italic">暂无记录数据</p>
            )}
          </div>
        </section>

        {/* 记录列表 */}
        <section className="space-y-6">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">最近活动</h3>
            <button className="text-xs font-bold text-primary-600 dark:text-primary-400 hover:underline">查看全部</button>
          </div>

          <div className="space-y-3">
            {isLoading ? (
              <div className="flex justify-center py-10">
                <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : activities.length > 0 ? (
              activities.map((record) => (
                <ActivityItem key={record.id} record={record} />
              ))
            ) : (
              <div className="flex flex-col items-center justify-center py-20 bg-white/50 dark:bg-gray-900/50 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-800">
                <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-600 mb-4">
                  <Plus size={32} />
                </div>
                <p className="text-gray-500 dark:text-gray-400 font-bold">还没有记录任何行为</p>
                <p className="text-gray-400 dark:text-gray-600 text-xs mt-1">点击侧边栏的 + 号开始记录你的第一项行为</p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 右侧：专注引擎与今日目标 */}
      <div className="lg:col-span-5 space-y-10">
        <section className="sticky top-0 space-y-10">
          {/* 番茄钟核心 */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest px-2 flex items-center gap-2">
              <div className="w-1 h-3 bg-primary-500 rounded-full" />
              专注引擎
            </h3>
            <PomodoroTimer />
          </div>

          {/* 正在进行的任务 */}
          {currentActivity && (
            <div className="space-y-4 animate-in slide-in-from-bottom-4 duration-500">
              <h3 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest px-2">当前活动</h3>
              <ActiveTask />
            </div>
          )}

          {/* 今日目标简述 */}
          <div className="bg-white dark:bg-gray-900 p-6 rounded-[2rem] border border-gray-100 dark:border-gray-800 shadow-sm space-y-4">
            <h3 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">今日目标</h3>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-green-500" />
                <span className="text-sm text-gray-600 dark:text-gray-400 flex-1">阅读 30 分钟</span>
                <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600">0/1</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-primary-500" />
                <span className="text-sm text-gray-600 dark:text-gray-400 flex-1">专注工作 4 小时</span>
                <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600">2.5/4</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}