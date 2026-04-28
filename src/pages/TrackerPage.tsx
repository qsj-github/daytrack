import { useEffect, useState, useRef } from 'react';
import { Globe, Clock, Zap, Award } from 'lucide-react';
import { useTrackerStore } from '../store/useTrackerStore';
import { useXPStore } from '../store/useXPStore';

export function TrackerPage() {
  const { sessions, isExtensionConnected, getTodayTotalMinutes, fetchSiteCategories } = useTrackerStore();
  const { profile, fetchProfile, getTodayXP, awardStudyTimeXP } = useXPStore();
  const [lastAwardedMinutes, setLastAwardedMinutes] = useState(0);
  const initializedRef = useRef(false);

  useEffect(() => {
    fetchSiteCategories();
    fetchProfile();
  }, [fetchSiteCategories, fetchProfile]);

  const todayMinutes = getTodayTotalMinutes();
  const todayXP = getTodayXP();

  // 当学习时间增加时发放 XP
  useEffect(() => {
    if (todayMinutes > 0 && todayMinutes > lastAwardedMinutes && initializedRef.current) {
      const delta = todayMinutes - lastAwardedMinutes;
      awardStudyTimeXP(delta);
      setLastAwardedMinutes(todayMinutes);
    }
    if (!initializedRef.current && todayMinutes > 0) {
      setLastAwardedMinutes(todayMinutes);
      initializedRef.current = true;
    }
  }, [todayMinutes]);

  if (!isExtensionConnected) {
    return (
      <div className="max-w-4xl mx-auto p-8">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">应用使用时间</h2>
            <p className="text-sm text-gray-400 mt-1">通过浏览器扩展追踪网页使用时间</p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center py-20 bg-white/50 dark:bg-gray-900/50 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-800">
          <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-600 mb-4">
            <Globe size={32} />
          </div>
          <p className="text-gray-500 dark:text-gray-400 font-bold">未连接浏览器扩展</p>
          <p className="text-gray-400 dark:text-gray-600 text-xs mt-1">前往设置页连接浏览器扩展以开始追踪</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">应用使用时间</h2>
          <p className="text-sm text-gray-400 mt-1">追踪学习时间，获取经验值</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className="bg-white dark:bg-gray-900 p-5 rounded-3xl shadow-sm border border-gray-100/50 dark:border-gray-800/50">
          <div className="flex items-center gap-2 mb-2">
            <Clock size={16} className="text-primary-500" />
            <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">今日学习</p>
          </div>
          <p className="text-2xl font-black text-gray-900 dark:text-gray-100">
            {todayMinutes}
            <span className="text-xs font-medium text-gray-400 dark:text-gray-500 ml-1">min</span>
          </p>
        </div>
        <div className="bg-white dark:bg-gray-900 p-5 rounded-3xl shadow-sm border border-gray-100/50 dark:border-gray-800/50">
          <div className="flex items-center gap-2 mb-2">
            <Zap size={16} className="text-yellow-500" />
            <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">今日 XP</p>
          </div>
          <p className="text-2xl font-black text-gray-900 dark:text-gray-100">
            +{todayXP}
            <span className="text-xs font-medium text-gray-400 dark:text-gray-500 ml-1">XP</span>
          </p>
        </div>
        <div className="bg-white dark:bg-gray-900 p-5 rounded-3xl shadow-sm border border-gray-100/50 dark:border-gray-800/50">
          <div className="flex items-center gap-2 mb-2">
            <Award size={16} className="text-orange-500" />
            <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">连续学习</p>
          </div>
          <p className="text-2xl font-black text-gray-900 dark:text-gray-100">
            {profile?.streakDays ?? 0}
            <span className="text-xs font-medium text-gray-400 dark:text-gray-500 ml-1">天</span>
          </p>
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white/50 dark:bg-gray-900/50 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-800">
          <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-600 mb-4">
            <Clock size={32} />
          </div>
          <p className="text-gray-500 dark:text-gray-400 font-bold">等待学习数据...</p>
          <p className="text-gray-400 dark:text-gray-600 text-xs mt-1">开始浏览学习网站，时间将自动记录</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-100/50 dark:border-gray-800/50 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-800">
            <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">今日记录</h3>
          </div>
          <div className="divide-y divide-gray-50 dark:divide-gray-800">
            {sessions
              .filter((s) => {
                const today = new Date().toISOString().split('T')[0];
                return new Date(s.timestamp).toISOString().split('T')[0] === today && !s.isIdle;
              })
              .map((s, i) => (
                <div key={i} className="flex items-center justify-between px-6 py-3">
                  <span className="text-sm text-gray-700 dark:text-gray-300">{s.domain}</span>
                  <span className="text-sm text-gray-400">{Math.round(s.duration / 60)} min</span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
