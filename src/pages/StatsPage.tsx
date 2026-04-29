import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Zap, BarChart3, Target, Flame, BookOpen, Brain, Trophy } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { db } from '../lib/db';
import { useXPStore } from '../store/useXPStore';
import { SUBJECTS } from '../data/knowledgeBase';
import type { XPRecord, PracticeRecord } from '../types';

const DAYS = 7;

function formatDate(ts: number): string {
  const d = new Date(ts);
  const month = d.getMonth() + 1;
  const day = d.getDate();
  return `${month}/${day}`;
}

function getDateKey(ts: number): string {
  return new Date(ts).toISOString().split('T')[0];
}

function getLastNDays(n: number): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().split('T')[0]);
  }
  return days;
}

interface SubjectStat {
  subjectId: string;
  total: number;
  correct: number;
}

export function StatsPage() {
  const navigate = useNavigate();
  const { profile, fetchProfile, fetchRecords } = useXPStore();

  const [xpRecords, setXpRecords] = useState<XPRecord[]>([]);
  const [practiceRecords, setPracticeRecords] = useState<PracticeRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchProfile();
    fetchRecords();
    loadData();
  }, [fetchProfile, fetchRecords]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [xp, practice] = await Promise.all([
        db.xpRecords.orderBy('earnedAt').reverse().toArray() as Promise<XPRecord[]>,
        db.practiceRecords.orderBy('answeredAt').reverse().toArray() as Promise<PracticeRecord[]>,
      ]);
      setXpRecords(xp);
      setPracticeRecords(practice);
    } catch {
      // 静默失败，显示空数据
    } finally {
      setIsLoading(false);
    }
  };

  // 统计计算
  const totalQuestions = practiceRecords.length;
  const correctCount = practiceRecords.filter(r => r.isCorrect).length;
  const correctRate = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  // 近 7 天活动图数据
  const last7Days = getLastNDays(DAYS);
  const dailyActivity = last7Days.map(dateKey => {
    const dayXP = xpRecords
      .filter(r => getDateKey(r.earnedAt) === dateKey)
      .reduce((sum, r) => sum + r.amount, 0);
    const dayPractice = practiceRecords
      .filter(r => getDateKey(r.answeredAt) === dateKey)
      .length;
    return {
      date: dateKey.slice(5),
      xp: dayXP,
      practice: dayPractice,
    };
  });

  // 分科目统计
  const subjectStats: SubjectStat[] = SUBJECTS.map(s => {
    const subjectRecords = practiceRecords.filter(r => r.subject === s.id);
    return {
      subjectId: s.id,
      total: subjectRecords.length,
      correct: subjectRecords.filter(r => r.isCorrect).length,
    };
  }).filter(s => s.total > 0);

  const totalXP = profile?.totalXP ?? 0;
  const streak = profile?.streakDays ?? 0;
  const level = profile?.currentLevel ?? 1;

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      {/* 页面标题 */}
      <div className="flex items-center gap-3 mb-2">
        <button onClick={() => navigate(-1)} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-all">
          <ChevronLeft size={20} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">学习统计</h2>
          <p className="text-xs text-gray-400 mt-0.5">追踪学习数据</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* 概览卡片 */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-gray-900 p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 bg-amber-100 dark:bg-amber-900/30 rounded-lg flex items-center justify-center">
                  <Zap size={16} className="text-amber-500" />
                </div>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-gray-100">{totalXP.toLocaleString()}</p>
              <p className="text-xs text-gray-400 mt-0.5">累计经验 · Lv.{level}</p>
            </div>

            <div className="bg-white dark:bg-gray-900 p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 bg-blue-100 dark:bg-blue-900/30 rounded-lg flex items-center justify-center">
                  <Target size={16} className="text-blue-500" />
                </div>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-gray-100">{totalQuestions}</p>
              <p className="text-xs text-gray-400 mt-0.5">已答题数</p>
            </div>

            <div className="bg-white dark:bg-gray-900 p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 bg-green-100 dark:bg-green-900/30 rounded-lg flex items-center justify-center">
                  <BarChart3 size={16} className="text-green-500" />
                </div>
              </div>
              <p className={`text-2xl font-black ${correctRate >= 60 ? 'text-green-500' : correctRate >= 40 ? 'text-yellow-500' : 'text-red-500'}`}>
                {correctRate}%
              </p>
              <p className="text-xs text-gray-400 mt-0.5">正确率</p>
            </div>

            <div className="bg-white dark:bg-gray-900 p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 bg-orange-100 dark:bg-orange-900/30 rounded-lg flex items-center justify-center">
                  <Flame size={16} className="text-orange-500" />
                </div>
              </div>
              <p className="text-2xl font-black text-gray-900 dark:text-gray-100">{streak}</p>
              <p className="text-xs text-gray-400 mt-0.5">连续学习天数</p>
            </div>
          </div>

          {/* 近 7 天活动图 */}
          <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
              <BarChart3 size={16} className="text-primary-500" />
              近 7 天学习活动
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyActivity} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#fff',
                      border: '1px solid #e5e7eb',
                      borderRadius: '12px',
                      fontSize: '13px',
                    }}
                  />
                  <Bar dataKey="xp" name="获得经验" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="practice" name="完成题目" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 分科目统计 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
                <Brain size={16} className="text-primary-500" />
                科目练习统计
              </h3>
              {subjectStats.length > 0 ? (
                <div className="space-y-3">
                  {subjectStats.map(stat => {
                    const subject = SUBJECTS.find(s => s.id === stat.subjectId);
                    const rate = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
                    return (
                      <div key={stat.subjectId} className="flex items-center gap-3">
                        <span className="text-sm w-24 truncate text-gray-700 dark:text-gray-300 font-medium">
                          {subject?.name ?? stat.subjectId}
                        </span>
                        <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-primary-500 to-indigo-500 transition-all"
                            style={{ width: `${rate}%` }}
                          />
                        </div>
                        <span className="text-xs text-gray-400 w-16 text-right tabular-nums">
                          {stat.correct}/{stat.total}
                        </span>
                        <span className={`text-xs font-bold w-10 text-right ${
                          rate >= 60 ? 'text-green-500' : rate >= 40 ? 'text-yellow-500' : 'text-red-500'
                        }`}>
                          {rate}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-gray-400">
                  <BookOpen size={32} className="mb-2 opacity-50" />
                  <p className="text-sm">暂无练习数据</p>
                  <p className="text-xs mt-1">去刷题中心开始练习吧</p>
                </div>
              )}
            </div>

            {/* XP 来源分布 */}
            <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
                <Trophy size={16} className="text-amber-500" />
                经验来源
              </h3>
              {xpRecords.length > 0 ? (
                <div className="space-y-2">
                  {Object.entries(
                    xpRecords.reduce<Record<string, { amount: number; count: number }>>((acc, r) => {
                      const source = r.source || 'other';
                      if (!acc[source]) acc[source] = { amount: 0, count: 0 };
                      acc[source].amount += r.amount;
                      acc[source].count += 1;
                      return acc;
                    }, {})
                  )
                    .sort((a, b) => b[1].amount - a[1].amount)
                    .slice(0, 6)
                    .map(([source, data]) => {
                      const labels: Record<string, string> = {
                        'study-time': '学习时间',
                        'ai-summary': 'AI 总结',
                        'ai-practice': 'AI 练习',
                        'path-complete': '路径完成',
                        'streak-bonus': '连续学习',
                        'daily-bonus': '每日首次',
                      };
                      const totalSourceXP = xpRecords.reduce((s, r) => s + r.amount, 0);
                      const pct = totalSourceXP > 0 ? Math.round((data.amount / totalSourceXP) * 100) : 0;
                      return (
                        <div key={source} className="flex items-center gap-3">
                          <span className="text-xs w-20 text-gray-600 dark:text-gray-400">
                            {labels[source] || source}
                          </span>
                          <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs text-gray-400 w-16 text-right tabular-nums">
                            +{data.amount}
                          </span>
                          <span className="text-xs text-gray-400 w-8 text-right">
                            {pct}%
                          </span>
                        </div>
                      );
                    })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-gray-400">
                  <Zap size={32} className="mb-2 opacity-50" />
                  <p className="text-sm">暂无经验记录</p>
                  <p className="text-xs mt-1">学习资料、刷题可获取经验值</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
