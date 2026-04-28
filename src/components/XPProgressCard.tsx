import { useEffect } from 'react';
import { Sparkles, Flame, TrendingUp, Award } from 'lucide-react';
import { useXPStore } from '../store/useXPStore';

const LEVEL_TITLES: Record<number, string> = {
  1: '白袍新手',
  2: '学徒',
  3: '学徒',
  4: '见习学者',
  5: '见习学者',
  6: '知识行者',
  7: '知识行者',
  8: '博学者',
  9: '博学者',
  10: '大贤者',
};

function getLevelTitle(level: number): string {
  if (level >= 50) return '至高圣者';
  if (level >= 40) return '神话大师';
  if (level >= 30) return '传奇英雄';
  if (level >= 20) return '卓越导师';
  if (level >= 10) return '大贤者';
  return LEVEL_TITLES[level] || '白袍新手';
}

const LEVEL_COLORS: Record<string, { bg: string; text: string; glow: string }> = {
  '白袍新手': { bg: 'from-gray-400 to-gray-500', text: 'text-gray-600', glow: 'shadow-gray-200' },
  '学徒': { bg: 'from-blue-400 to-blue-500', text: 'text-blue-600', glow: 'shadow-blue-200' },
  '见习学者': { bg: 'from-green-400 to-green-500', text: 'text-green-600', glow: 'shadow-green-200' },
  '知识行者': { bg: 'from-purple-400 to-purple-500', text: 'text-purple-600', glow: 'shadow-purple-200' },
  '博学者': { bg: 'from-amber-400 to-orange-500', text: 'text-amber-600', glow: 'shadow-amber-200' },
  '大贤者': { bg: 'from-red-400 to-pink-500', text: 'text-red-600', glow: 'shadow-red-200' },
  '卓越导师': { bg: 'from-cyan-400 to-blue-500', text: 'text-cyan-600', glow: 'shadow-cyan-200' },
  '传奇英雄': { bg: 'from-yellow-400 to-amber-500', text: 'text-yellow-600', glow: 'shadow-yellow-200' },
  '神话大师': { bg: 'from-rose-400 to-red-500', text: 'text-rose-600', glow: 'shadow-rose-200' },
  '至高圣者': { bg: 'from-violet-400 via-purple-500 to-fuchsia-500', text: 'text-violet-600', glow: 'shadow-violet-200' },
};

const LEVEL_AVATARS: Record<string, string> = {
  '白袍新手': '🧙',
  '学徒': '📚',
  '见习学者': '📖',
  '知识行者': '⚔️',
  '博学者': '🎓',
  '大贤者': '👑',
  '卓越导师': '🌟',
  '传奇英雄': '🏆',
  '神话大师': '🔥',
  '至高圣者': '✨',
};

export function XPProgressCard() {
  const { profile, fetchProfile, fetchRecords, getLevel, getXPProgress, getTodayXP } = useXPStore();

  useEffect(() => {
    fetchProfile();
    fetchRecords();
  }, [fetchProfile, fetchRecords]);

  const level = getLevel();
  const progress = getXPProgress();
  const todayXP = getTodayXP();
  const title = getLevelTitle(level);
  const avatar = LEVEL_AVATARS[title] || '🧙';
  const colors = LEVEL_COLORS[title] || LEVEL_COLORS['白袍新手'];

  return (
    <div className="bg-white dark:bg-gray-900 p-6 rounded-[2rem] border border-gray-100 dark:border-gray-800 shadow-sm space-y-5">
      {/* 标题 */}
      <div className="flex items-center gap-2 px-1">
        <div className="w-1 h-4 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full" />
        <h3 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
          学习角色
        </h3>
      </div>

      {/* 角色卡片 */}
      <div className="relative overflow-hidden bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-800 dark:to-gray-900 rounded-2xl p-6">
        {/* 背景装饰 */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-primary-500/10 to-transparent rounded-full blur-2xl" />
        <div className="absolute bottom-0 left-0 w-24 h-24 bg-gradient-to-tr from-primary-500/5 to-transparent rounded-full blur-xl" />

        <div className="relative flex flex-col items-center">
          {/* 头像 */}
          <div className={`relative w-20 h-20 bg-gradient-to-br ${colors.bg} rounded-2xl flex items-center justify-center mb-3 shadow-lg ${colors.glow}`}>
            <span className="text-4xl drop-shadow-sm">{avatar}</span>
            {/* 等级徽章 */}
            <div className="absolute -bottom-1 -right-1 w-7 h-7 bg-white dark:bg-gray-900 rounded-full flex items-center justify-center shadow-md">
              <span className="text-[10px] font-black text-primary-600">{level}</span>
            </div>
          </div>

          {/* 称号 */}
          <p className={`text-sm font-bold ${colors.text}`}>{title}</p>
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">Lv.{level}</p>
        </div>
      </div>

      {/* 进度条 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-500 dark:text-gray-400">升级进度</span>
          <span className="font-medium text-gray-600 dark:text-gray-300">
            {progress.current} / {progress.required} XP
          </span>
        </div>
        <div className="h-3 w-full bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
          <div
            className={`h-full bg-gradient-to-r ${colors.bg} rounded-full transition-all duration-700 ease-out`}
            style={{ width: `${progress.percentage}%` }}
          />
        </div>
        <p className="text-[10px] text-gray-400 dark:text-gray-500 text-right">
          还需 {Math.max(0, progress.required - progress.current)} XP 升级
        </p>
      </div>

      {/* 统计数据 */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 flex items-center gap-3">
          <div className="w-9 h-9 bg-amber-100 dark:bg-amber-900/30 rounded-lg flex items-center justify-center">
            <Sparkles size={18} className="text-amber-500" />
          </div>
          <div>
            <p className="text-[10px] text-gray-400 dark:text-gray-500">今日经验</p>
            <p className="text-sm font-bold text-gray-700 dark:text-gray-200">+{todayXP} XP</p>
          </div>
        </div>

        <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 flex items-center gap-3">
          <div className="w-9 h-9 bg-orange-100 dark:bg-orange-900/30 rounded-lg flex items-center justify-center">
            <Flame size={18} className="text-orange-500" />
          </div>
          <div>
            <p className="text-[10px] text-gray-400 dark:text-gray-500">连续学习</p>
            <p className="text-sm font-bold text-gray-700 dark:text-gray-200">{profile?.streakDays ?? 0} 天</p>
          </div>
        </div>

        <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 flex items-center gap-3">
          <div className="w-9 h-9 bg-primary-100 dark:bg-primary-900/30 rounded-lg flex items-center justify-center">
            <TrendingUp size={18} className="text-primary-500" />
          </div>
          <div>
            <p className="text-[10px] text-gray-400 dark:text-gray-500">累计经验</p>
            <p className="text-sm font-bold text-gray-700 dark:text-gray-200">{profile?.totalXP ?? 0} XP</p>
          </div>
        </div>

        <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 flex items-center gap-3">
          <div className="w-9 h-9 bg-purple-100 dark:bg-purple-900/30 rounded-lg flex items-center justify-center">
            <Award size={18} className="text-purple-500" />
          </div>
          <div>
            <p className="text-[10px] text-gray-400 dark:text-gray-500">当前等级</p>
            <p className="text-sm font-bold text-gray-700 dark:text-gray-200">Lv.{level}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
