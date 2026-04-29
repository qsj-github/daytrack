import { BrowserRouter, Routes, Route, Outlet, Navigate } from 'react-router-dom';
import { Calendar, GraduationCap, LogOut, Shield } from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Toaster } from 'react-hot-toast';

import { Sidebar } from './components/Sidebar';
import { TodayPage } from './pages/TodayPage';
import { TrackerPage } from './pages/TrackerPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { MaterialDetailPage } from './pages/MaterialDetailPage';
import { StatsPage } from './pages/StatsPage';
import { TasksPage } from './pages/TasksPage';
import { JournalPage } from './pages/JournalPage';
import { DocPage } from './pages/DocPage';
import { SettingsPage } from './pages/SettingsPage';
import { LoginPage } from './pages/LoginPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { PracticePage } from './pages/PracticePage';
import { WrongNotesPage } from './pages/WrongNotesPage';
import { useAuthStore } from './store/useAuthStore';

function MasterLayout() {
  const { currentUser, logout } = useAuthStore();

  return (
    <div className="flex h-screen w-screen bg-gray-50 dark:bg-gray-950 overflow-hidden font-sans transition-colors duration-300">
      <Sidebar />

      <main className="flex-1 flex flex-col overflow-hidden bg-gray-50/50 dark:bg-gray-950/50">
        <header className="h-20 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-b border-gray-100 dark:border-gray-800 flex items-center justify-between px-10 z-10">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">学习中心 · DayTrack</h1>
            <p className="text-xs font-medium text-gray-400 dark:text-gray-500 uppercase tracking-widest mt-0.5 flex items-center gap-1.5">
              <Calendar size={12} />
              {format(new Date(), 'yyyy年MM月dd日 EEEE', { locale: zhCN })}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {currentUser?.role === 'admin' && (
              <span className="flex items-center gap-1 px-2 py-0.5 bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 text-[10px] font-bold rounded-full uppercase tracking-widest">
                <Shield size={10} />
                Admin
              </span>
            )}
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-primary-500 to-indigo-500 border-2 border-white dark:border-gray-800 shadow-sm flex items-center justify-center text-lg">
                {currentUser?.avatar || '🧙'}
              </div>
              <div className="hidden sm:block">
                <p className="text-sm font-bold text-gray-900 dark:text-gray-100 leading-tight">{currentUser?.nickname || '用户'}</p>
                <p className="text-[10px] text-gray-400">@{currentUser?.username}</p>
              </div>
            </div>
            <button
              onClick={logout}
              className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
              title="退出登录"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function AuthGuard({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<AuthGuard><MasterLayout /></AuthGuard>}>
          <Route index element={<TodayPage />} />
          <Route path="tracker" element={<TrackerPage />} />
          <Route path="materials" element={<MaterialsPage />} />
          <Route path="material/:id" element={<MaterialDetailPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="journal/:date" element={<JournalPage />} />
          <Route path="doc/:id" element={<DocPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="knowledge" element={<KnowledgePage />} />
          <Route path="practice" element={<PracticePage />} />
          <Route path="wrong-notes" element={<WrongNotesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
