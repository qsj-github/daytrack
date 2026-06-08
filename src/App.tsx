import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Outlet, Navigate } from 'react-router-dom';
import { Calendar, LogOut, Shield } from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Toaster } from 'react-hot-toast';

import { Sidebar } from './components/Sidebar';
import { MaterialsPage } from './pages/MaterialsPage';
import { MaterialDetailPage } from './pages/MaterialDetailPage';
import { StatsPage } from './pages/StatsPage';
import { TasksPage } from './pages/TasksPage';
import { DocPage } from './pages/DocPage';
import { SettingsPage } from './pages/SettingsPage';
import { LoginPage } from './pages/LoginPage';
import { PracticePage } from './pages/PracticePage';
import { WrongNoteSummaryPage } from './pages/WrongNoteSummaryPage';

import { KnowledgeGraphPage } from './pages/KnowledgeGraphPage';
import { AiQuestionGenPage } from './pages/AiQuestionGenPage';
import { MockExamPage } from './pages/MockExamPage';
import DashboardPage from './pages/DashboardPage';
import FlashcardPage from './pages/FlashcardPage';
import CalendarPage from './pages/CalendarPage';
import ProfilePage from './pages/ProfilePage';
import LeaderboardPage from './pages/LeaderboardPage';
import { useAuthStore } from './store/useAuthStore';
import { checkAndNotify, requestNotificationPermission } from './services/reminderService';
import { OfflineBanner } from './components/OfflineBanner';

function MasterLayout() {
  const { currentUser, logout } = useAuthStore();

  // 启动时检查复习提醒
  useEffect(() => {
    if (!currentUser) return;
    requestNotificationPermission().then(() => {
      checkAndNotify(currentUser.id);
    });
  }, [currentUser]);

  return (
    <div className="flex h-screen w-screen overflow-hidden font-sans transition-colors duration-300" style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-ink)' }}>
      <OfflineBanner />
      <Sidebar />

      <main className="flex-1 flex flex-col overflow-hidden" style={{ backgroundColor: 'var(--color-surface-soft)' }}>
        <header className="h-14 flex items-center justify-between px-8 z-10 flex-shrink-0" style={{ backgroundColor: 'var(--color-canvas)', borderBottom: '1px solid var(--color-hairline)' }}>
          <p className="text-body-sm flex items-center gap-1.5" style={{ color: 'var(--color-steel)' }}>
            <Calendar size={13} />
            {format(new Date(), 'yyyy年MM月dd日 EEEE', { locale: zhCN })}
          </p>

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
          <Route index element={<Navigate to="/practice" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="flashcard" element={<FlashcardPage />} />
          <Route path="materials" element={<MaterialsPage />} />
          <Route path="material/:id" element={<MaterialDetailPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="doc/:id" element={<DocPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="practice" element={<PracticePage />} />
          <Route path="wrong-notes" element={<Navigate to="/wrong-note-summary" replace />} />
          <Route path="wrong-note-summary" element={<WrongNoteSummaryPage />} />
          <Route path="weakness" element={<Navigate to="/wrong-note-summary" replace />} />
          <Route path="knowledge" element={<KnowledgeGraphPage />} />
          <Route path="knowledge/:subjectId" element={<KnowledgeGraphPage />} />
          <Route path="ai-gen" element={<AiQuestionGenPage />} />
          <Route path="mock-exam" element={<MockExamPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="leaderboard" element={<LeaderboardPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
