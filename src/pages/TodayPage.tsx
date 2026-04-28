import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, ArrowRight, ExternalLink } from 'lucide-react';
import { useMaterialStore } from '../store/useMaterialStore';
import { useTrackerStore } from '../store/useTrackerStore';
import { LearningPathView } from '../components/LearningPathView';
import { XPProgressCard } from '../components/XPProgressCard';

export function TodayPage() {
  const { materials, fetchMaterials } = useMaterialStore();
  const { getTodayTotalMinutes } = useTrackerStore();
  const navigate = useNavigate();

  useEffect(() => {
    fetchMaterials();
  }, [fetchMaterials]);

  const todayMinutes = getTodayTotalMinutes();

  const recentMaterials = materials.slice(0, 3);

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 p-8">
      {/* 左侧：概览 */}
      <div className="lg:col-span-7 space-y-10">
        <section className="grid grid-cols-1 gap-4">
          {[
            { label: '今日学习', value: String(todayMinutes), unit: 'min' },
          ].map((stat, i) => (
            <div key={i} className="bg-white dark:bg-gray-900 p-5 rounded-3xl shadow-sm border border-gray-100/50 dark:border-gray-800/50 hover:shadow-md dark:hover:bg-gray-800/50 transition-all duration-300">
              <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-1">{stat.label}</p>
              <p className="text-2xl font-black text-gray-900 dark:text-gray-100">
                {stat.value}
                <span className="text-xs font-medium text-gray-400 dark:text-gray-500 ml-1">{stat.unit}</span>
              </p>
            </div>
          ))}
        </section>

        {/* 最近资料 */}
        <section className="space-y-6">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">最近资料</h3>
            <button
              onClick={() => navigate('/materials')}
              className="flex items-center gap-1 text-xs text-primary-500 hover:text-primary-700 font-bold transition-colors"
            >
              查看全部
              <ArrowRight size={12} />
            </button>
          </div>
          {recentMaterials.length > 0 ? (
            <div className="space-y-3">
              {recentMaterials.map((m) => (
                <div
                  key={m.id}
                  onClick={() => navigate(`/material/${m.id}`)}
                  className="bg-white dark:bg-gray-900 p-4 rounded-2xl border border-gray-100/50 dark:border-gray-800/50 hover:shadow-md hover:border-primary-200 dark:hover:border-primary-800 transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${
                      m.status === 'completed' ? 'bg-green-500' :
                      m.status === 'in-progress' ? 'bg-blue-500' : 'bg-gray-300'
                    }`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">{m.title}</p>
                      <p className="text-xs text-gray-400">{m.type === 'article' ? '文章' : 'PDF'} · {m.difficulty === 'beginner' ? '入门' : m.difficulty === 'intermediate' ? '进阶' : '高级'}</p>
                    </div>
                    <ExternalLink size={14} className="text-gray-300 dark:text-gray-600 group-hover:text-primary-500 transition-colors" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 bg-white/50 dark:bg-gray-900/50 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-800">
              <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-600 mb-4">
                <GraduationCap size={32} />
              </div>
              <p className="text-gray-500 dark:text-gray-400 font-bold">还没有添加学习资料</p>
              <p className="text-gray-400 dark:text-gray-600 text-xs mt-1">点击侧边栏的 + 号开始添加你的第一份学习资料</p>
            </div>
          )}
        </section>
      </div>

      {/* 右侧：角色 & 进度 */}
      <div className="lg:col-span-5 space-y-10">
        <section className="sticky top-0 space-y-10">
          {/* XP 进度卡片 */}
          <XPProgressCard />

          {/* 学习路径 */}
          <div className="bg-white dark:bg-gray-900 p-6 rounded-[2rem] border border-gray-100 dark:border-gray-800 shadow-sm space-y-4">
            <h3 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">学习路径</h3>
            <LearningPathView />
          </div>
        </section>
      </div>
    </div>
  );
}
