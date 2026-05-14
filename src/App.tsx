import { BrowserRouter, Routes, Route, Outlet, Navigate } from 'react-router-dom';
import { Calendar, GraduationCap, LogOut, Shield } from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Toaster } from 'react-hot-toast';

import { Sidebar } from './components/Sidebar';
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
import { WrongNoteSummaryPage } from './pages/WrongNoteSummaryPage';
import { WeaknessPage } from './pages/WeaknessPage';
import { useAuthStore } from './store/useAuthStore';

function MasterLayout() {
  const { currentUser, logout } = useAuthStore();

  return (
    <div className="flex h-screen w-screen overflow-hidden font-sans transition-colors duration-300" style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-ink)' }}>
      <Sidebar />

      <main className="flex-1 flex flex-col overflow-hidden" style={{ backgroundColor: 'var(--color-surface-soft)' }}>
        <header className="h-14 flex items-center justify-between px-8 z-10 flex-shrink-0" style={{ backgroundColor: 'var(--color-canvas)', borderBottom: '1px solid var(--color-hairline)' }}>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-md flex items-center justify-center" style={{ backgroundColor: 'var(--color-primary)' }}>
                <GraduationCap size={16} className="text-white" />
              </div>
              <h1 className="text-body-sm-medium tracking-tight" style={{ color: 'var(--color-ink)' }}>DayTrack</h1>
            </div>
            <div className="w-px h-4" style={{ backgroundColor: 'var(--color-hairline)' }} />
            <p className="text-caption flex items-center gap-1.5" style={{ color: 'var(--color-steel)' }}>
              <Calendar size={12} />
              {format(new Date(), 'yyyy年MM月dd日 EEEE', { locale: zhCN })}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {currentUser?.role === 'admin' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-micro-upper" style={{ backgroundColor: 'var(--card-tint-yellow-bold)', color: 'var(--color-charcoal)' }}>
                <Shield size={10} />
                Admin
              </span>
            )}
            <div className="flex items-center gap-2 pl-3" style={{ borderLeft: '1px solid var(--color-hairline)' }}>
              <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold text-white" style={{ backgroundColor: 'var(--color-primary)' }}>
                {currentUser?.avatar || '🧙'}
              </div>
              <span className="hidden sm:block text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
                {currentUser?.nickname || '用户'}
              </span>
            </div>
            <button
              onClick={logout}
              className="p-1.5 rounded-md transition-colors hover:bg-gray-100 dark:hover:bg-gray-800"
              style={{ color: 'var(--color-steel)' }}
              title="退出登录"
            >
              <LogOut size={14} />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto scrollbar-thin">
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
          <Route index element={<Navigate to="/knowledge" replace />} />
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
          <Route path="wrong-notes" element={<Navigate to="/wrong-note-summary" replace />} />
          <Route path="wrong-note-summary" element={<WrongNoteSummaryPage />} />
          <Route path="weakness" element={<WeaknessPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
