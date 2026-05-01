import { BrowserRouter, Routes, Route, Outlet, Navigate } from 'react-router-dom';
import { Calendar, GraduationCap, LogOut, Shield } from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Toaster } from 'react-hot-toast';

import { Sidebar } from './components/Sidebar';
import { TodayPage } from './pages/TodayPage';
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
        <header className="h-16 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-b border-gray-100 dark:border-gray-800 flex items-center justify-between px-8 z-10 flex-shrink-0">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 bg-gradient-to-br from-primary-500 to-indigo-600 rounded-lg flex items-center justify-center shadow-sm">
                <GraduationCap size={18} className="text-white" />
              </div>
              <h1 className="text-base font-bold text-gray-900 dark:text-gray-100 tracking-tight">DayTrack</h1>
            </div>
            <div className="w-px h-5 bg-gray-200 dark:bg-gray-700" />
            <p className="text-xs font-medium text-gray-400 dark:text-gray-500 flex items-center gap-1.5">
              <Calendar size={12} />
              {format(new Date(), 'yyyy年MM月dd日 EEEE', { locale: zhCN })}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {currentUser?.role === 'admin' && (
              <span className="flex items-center gap-1 px-2 py-0.5 bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 text-[10px] font-bold rounded-full uppercase tracking-widest">
                <Shield size={10} />
                Admin
              </span>
            )}
            <div className="flex items-center gap-2.5 pl-2 border-l border-gray-200 dark:border-gray-700">
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-primary-500 to-indigo-500 flex items-center justify-center text-sm shadow-sm">
                {currentUser?.avatar || '🧙'}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{currentUser?.nickname || '用户'}</p>
              </div>
            </div>
            <button
              onClick={logout}
              className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
              title="退出登录"
            >
              <LogOut size={16} />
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
