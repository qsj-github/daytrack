import React from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';

export default function AdminDashboard() {
  const currentUser = useAuthStore(state => state.currentUser);
  const navigate = useNavigate();
  const location = useLocation();

  if (currentUser?.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-50 dark:from-gray-900 dark:to-gray-800">
        <div className="text-center bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-xl p-10 max-w-md mx-4 border border-white/20">
          <div className="text-6xl mb-6">🔒</div>
          <h1 className="text-3xl font-bold text-gray-800 dark:text-white mb-3">权限不足</h1>
          <p className="text-gray-600 dark:text-gray-300 mb-6 text-lg">需要管理员权限才能访问</p>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-gradient-to-r from-indigo-500 to-purple-600 text-white rounded-xl hover:shadow-lg transition-all duration-200 font-medium text-lg"
          >
            返回首页
          </button>
        </div>
      </div>
    );
  }

  const tabs = [
    { key: '', label: '总览', icon: '📊' },
    { key: 'users', label: '用户管理', icon: '👥' },
    { key: 'knowledge', label: '知识图谱', icon: '🌳' },
  ];

  const currentTab = location.pathname.split('/admin/')[1] || '';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
      {/* Header */}
      <header className="bg-white/70 dark:bg-gray-800/70 backdrop-blur-xl border-b border-gray-200/50 dark:border-gray-700/50 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">👑</span>
            <h1 className="text-xl font-bold text-gray-800 dark:text-white">管理后台</h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-500 dark:text-gray-400">
              {currentUser.nickname || currentUser.username}
            </span>
            <button
              onClick={() => navigate('/')}
              className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
            >
              返回前台
            </button>
          </div>
        </div>
      </header>

      {/* Nav Tabs */}
      <nav className="bg-white/50 dark:bg-gray-800/50 backdrop-blur-sm border-b border-gray-200/30 dark:border-gray-700/30">
        <div className="max-w-7xl mx-auto px-6 flex gap-1">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => navigate(`/admin${tab.key ? `/${tab.key}` : ''}`)}
              className={`px-5 py-3 text-sm font-medium rounded-t-lg transition-colors ${
                currentTab === tab.key
                  ? 'bg-white dark:bg-gray-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
              }`}
            >
              <span className="mr-1.5">{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>
      </nav>

      {/* Content */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
