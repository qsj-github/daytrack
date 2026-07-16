import { useEffect, Suspense, lazy, Component, type ReactNode, type ErrorInfo } from 'react';
import { BrowserRouter, Routes, Route, Outlet, Navigate, useLocation } from 'react-router-dom';
import { Calendar, LogOut, Shield } from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Toaster } from 'react-hot-toast';

import { Sidebar } from './components/Sidebar';
import { LoginPage } from './pages/LoginPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { PracticePage } from './pages/PracticePage';
import { HomePage } from './pages/HomePage';
import { TasksPage } from './pages/TasksPage';
import { SettingsPage } from './pages/SettingsPage';
import { AiQuestionGenPage } from './pages/AiQuestionGenPage';
import { MockExamPage } from './pages/MockExamPage';
import { BreakthroughPage } from './pages/BreakthroughPage';
import FlashcardPage from './pages/FlashcardPage';
import ProfilePage from './pages/ProfilePage';
import { KnowledgeQAPage } from './pages/KnowledgeQAPage';
import { PracticeResultPage } from './pages/PracticeResultPage';
import { TextbookPage } from '@/pages/TextbookPage';
import { useAuthStore } from './store/useAuthStore';
import { checkAndNotify, requestNotificationPermission } from './services/reminderService';
import { OfflineBanner } from './components/OfflineBanner';
import { AuthGuard } from './components/AuthGuard';

// ─── Lazy-loaded heavy pages (split vendor chunks) ───
const MaterialsPage = lazy(() => import('./pages/MaterialsPage').then(m => ({ default: m.MaterialsPage })));
const MaterialDetailPage = lazy(() => import('./pages/MaterialDetailPage').then(m => ({ default: m.MaterialDetailPage })));
const StatsPage = lazy(() => import('./pages/StatsPage').then(m => ({ default: m.StatsPage })));
const DocPage = lazy(() => import('./pages/DocPage').then(m => ({ default: m.DocPage })));
const WrongNoteSummaryPage = lazy(() => import('./pages/WrongNoteSummaryPage').then(m => ({ default: m.WrongNoteSummaryPage })));
const WrongQuestionAnalysis = lazy(() => import('./pages/WrongQuestionAnalysis'));
const KnowledgeGraphPage = lazy(() => import('./pages/KnowledgeGraphPage').then(m => ({ default: m.KnowledgeGraphPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AdminDashboard = lazy(() => import('@/pages/AdminDashboard').then(m => ({ default: m.AdminDashboard })));

// ──────────────────── Error Boundary ────────────────────

class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; error: Error | null }
> {
  state = { hasError: false, error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 32, fontFamily: 'monospace', color: '#c00', whiteSpace: 'pre-wrap' }}>
          <h2>💥 Runtime Error</h2>
          <p>{this.state.error?.message}</p>
          {/* 安全：仅开发环境显示 stack trace，生产环境隐藏避免泄露内部结构 */}
          {import.meta.env.DEV && (
            <p style={{ fontSize: 12, color: '#666', marginTop: 12 }}>
              {this.state.error?.stack}
            </p>
          )}
          <button
            onClick={() => { this.setState({ hasError: false, error: null }); window.location.reload(); }}
            style={{ marginTop: 16, padding: '8px 16px', cursor: 'pointer' }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function MasterLayout() {
  const { currentUser, logout } = useAuthStore();
  const location = useLocation();
  // 教材学习页使用 iframe 内嵌 PDF.js viewer，需要占满剩余高度且不允许外层滚动
  // （否则 iframe h-full 无法正确获取高度，PDF 只显示一小块）
  const isTextbookPage = location.pathname.startsWith('/textbook');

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
        <header className="h-14 flex items-center justify-between px-8 z-10 flex-shrink-0 bg-white/60 dark:bg-white/[0.05] backdrop-blur-xl border-b border-white/30 dark:border-white/[0.06]">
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

        <div
          className={`flex-1 min-h-0 ${isTextbookPage ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'} scrollbar-thin`}
        >
          <Suspense fallback={
            <div className="flex items-center justify-center h-full">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
                <span className="text-sm" style={{ color: 'var(--color-steel)' }}>加载中…</span>
              </div>
            </div>
          }>
            {isTextbookPage ? (
              <div className="flex-1 min-h-0 flex flex-col">
                <Outlet />
              </div>
            ) : (
              <Outlet />
            )}
          </Suspense>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
    <BrowserRouter>
      <Toaster position="top-center" />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/" element={<AuthGuard><MasterLayout /></AuthGuard>}>
          <Route index element={<Navigate to="/home" replace />} />
          <Route path="home" element={<HomePage />} />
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
          <Route path="wrong-analysis" element={<WrongQuestionAnalysis />} />
          <Route path="weakness" element={<Navigate to="/wrong-note-summary" replace />} />
          <Route path="knowledge" element={<KnowledgeGraphPage />} />
          <Route path="knowledge/:subjectId" element={<KnowledgeGraphPage />} />
          <Route path="textbook" element={<TextbookPage />} />
          <Route path="textbook/:subjectId" element={<TextbookPage />} />
          <Route path="textbook/:subjectId/:nodeId" element={<TextbookPage />} />
          <Route path="knowledge-qa" element={<KnowledgeQAPage />} />
          <Route path="breakthrough" element={<BreakthroughPage />} />
          <Route path="ai-gen" element={<AiQuestionGenPage />} />
          <Route path="mock-exam" element={<MockExamPage />} />
          <Route path="practice-result" element={<PracticeResultPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="admin" element={<AdminDashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
    </ErrorBoundary>
  );
}
