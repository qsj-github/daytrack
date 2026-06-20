import { useState, useEffect } from 'react';
import { api } from '@/services/api';

interface AdminStats {
  total_users: number;
  active_users: number;
  admin_users: number;
  total_questions: number;
}

export default function AdminOverview() {
  const [stats, setStats] = useState<AdminStats | null>(null);

  useEffect(() => {
    api.get<AdminStats>('/api/admin/stats').then(setStats).catch(() => {});
  }, []);

  if (!stats) {
    return <div className="animate-pulse h-48 bg-gray-100 dark:bg-gray-800 rounded-xl" />;
  }

  const cards = [
    { label: '总用户', value: stats.total_users, icon: '👥', color: 'from-blue-500 to-indigo-600' },
    { label: '活跃用户', value: stats.active_users, icon: '🟢', color: 'from-green-500 to-emerald-600' },
    { label: '管理员', value: stats.admin_users, icon: '👑', color: 'from-amber-500 to-orange-600' },
    { label: '题库总量', value: stats.total_questions, icon: '📝', color: 'from-purple-500 to-pink-600' },
  ];

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-800 dark:text-white">数据概览</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {cards.map(card => (
          <div
            key={card.label}
            className="relative overflow-hidden rounded-2xl bg-white dark:bg-gray-800 shadow-lg hover:shadow-xl transition-shadow p-6"
          >
            <div className={`absolute top-0 right-0 w-20 h-20 bg-gradient-to-br ${card.color} rounded-bl-[3rem] opacity-10`} />
            <div className="text-3xl mb-3">{card.icon}</div>
            <div className="text-3xl font-bold text-gray-800 dark:text-white">{card.value}</div>
            <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">{card.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
