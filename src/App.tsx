import { useEffect, Suspense, lazy, Component, useState, useRef, type ReactNode, type ErrorInfo } from 'react';
import { BrowserRouter, Routes, Route, Outlet, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Calendar, LogOut, Shield, Settings, LayoutDashboard, User } from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Toaster } from 'react-hot-toast';

import { ROUTES } from '@/constants/routes';
import { Sidebar } from './components/Sidebar';
import { LoginPage } from './pages/LoginPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { PracticePage } from './pages/PracticePage';
import { HomePage } from './pages/HomePage';
import { TasksPage } from './pages/TasksPage';
import { SettingsPage } from './pages/SettingsPage';
import { MockExamPage } from './pages/MockExamPage';
import { BreakthroughPage } from './pages/BreakthroughPage';
import FlashcardPage from './pages/FlashcardPage';
import ProfilePage from './pages/ProfilePage';
import { PracticeResultPage } from './pages/PracticeResultPage';
import { TextbookPage } from '@/pages/TextbookPage';
import { useAuthStore } from './store/useAuthStore';
import { checkAndNotify, requestNotificationPermission } from './services/reminderService';
import { OfflineBanner } from './components/OfflineBanner';
import { AuthGuard } from './components/AuthGuard';
import { reportError } from './services/errorReporter';

// ─── Lazy-loaded heavy pages (split vendor chunks) ───
const MaterialsPage = lazy(() => import('./pages/MaterialsPage').then(m => ({ default: m.MaterialsPage })));
const MaterialDetailPage = lazy(() => import('./pages/MaterialDetailPage').then(m => ({ default: m.MaterialDetailPage })));
const StatsPage = lazy(() => import('./pages/StatsPage').then(m => ({ default: m.StatsPage })));
const DocPage = lazy(() => import('./pages/DocPage').then(m => ({ default: m.DocPage })));
const WrongNoteSummaryPage = lazy(() => import('./pages/WrongNoteSummaryPage').then(m => ({ default: m.WrongNoteSummaryPage })));
const KnowledgeGraphPage = lazy(() => import('./pages/KnowledgeGraphPage').then(m => ({ default: m.KnowledgeGraphPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const LearningHubPage = lazy(() => import('./pages/LearningHubPage').then(m => ({ default: m.LearningHubPage })));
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
    // 渲染错误上报（window error 捕不到渲染期异常，此处补齐采集缺口）
    reportError('errorboundary', error.message, info.componentStack ?? error.stack);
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
  const navigate = useNavigate();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  // 教材学习页使用 iframe 内嵌 PDF.js viewer，需要占满剩余高度且不允许外层滚动
  // （否则 iframe h-full 无法正确获取高度，PDF 只显示一小块）
  const isTextbookPage = location.pathname.startsWith(ROUTES.TEXTBOOK);

  // 启动时检查复习提醒
  useEffect(() => {
    if (!currentUser) return;
    requestNotificationPermission().then(() => {
      checkAndNotify(currentUser.id);
    });
  }, [currentUser]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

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
              <button
                onClick={() => navigate(ROUTES.ADMIN)}
                title="打开管理后台"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-micro-upper cursor-pointer transition-opacity hover:opacity-75"
                style={{ backgroundColor: 'var(--card-tint-yellow-bold)', color: 'var(--color-charcoal)' }}
              >
                <Shield size={10} />
                Admin
              </button>
            )}
            <div className="relative" ref={userMenuRef}>
              <button
                onClick={() => setUserMenuOpen(prev => !prev)}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-label="用户菜单"
                className="flex items-center gap-2 pl-3"
                style={{ borderLeft: '1px solid var(--color-hairline)' }}
              >
                <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold text-white" style={{ backgroundColor: 'var(--color-primary)' }}>
                  {currentUser?.avatar || '🧙'}
                </div>
                <span className="hidden sm:block text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
                  {currentUser?.nickname || '用户'}
                </span>
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  aria-label="用户操作菜单"
                  className="absolute right-0 top-full mt-2 w-44 rounded-lg py-1 shadow-lg border"
                  style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-hairline)' }}
                >
                  <button
                    role="menuitem"
                    onClick={() => { navigate(ROUTES.DASHBOARD); setUserMenuOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-body-sm transition-colors hover:bg-[var(--color-surface-soft)]"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    <LayoutDashboard size={14} style={{ color: 'var(--color-steel)' }} />
                    我的数据
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => { navigate(ROUTES.PROFILE); setUserMenuOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-body-sm transition-colors hover:bg-[var(--color-surface-soft)]"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    <User size={14} style={{ color: 'var(--color-steel)' }} />
                    个人资料
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => { navigate(ROUTES.SETTINGS); setUserMenuOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-body-sm transition-colors hover:bg-[var(--color-surface-soft)]"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    <Settings size={14} style={{ color: 'var(--color-steel)' }} />
                    设置
                  </button>
                  <div className="my-1" style={{ borderTop: '1px solid var(--color-hairline)' }} />
                  <button
                    role="menuitem"
                    onClick={() => { logout(); setUserMenuOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-body-sm transition-colors hover:bg-[var(--color-surface-soft)]"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    <LogOut size={14} style={{ color: 'var(--color-steel)' }} />
                    退出登录
                  </button>
                </div>
              )}
            </div>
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
  // Cookie 会话校验：persist 的 isAuthenticated 只是 UI 态，启动时向服务端确认一次，
  // 会话失效则静默清除，避免带着过期 UI 态渲染出"假登录"界面
  const verifySession = useAuthStore((s) => s.verifySession);
  useEffect(() => {
    void verifySession();
  }, [verifySession]);

  // 启动时清扫过期的 AI 解析缓存（7 天 TTL，按 expiresAt 索引全库删除）。
  // 动态导入：避免把 rag 流式服务打进入口 chunk，失败静默不影响启动
  useEffect(() => {
    void import('@/services/aiExplanationService')
      .then((m) => m.sweepExpiredExplanations())
      .catch(() => undefined);
  }, []);

  return (
    <ErrorBoundary>
    <BrowserRouter>
      <Toaster position="top-center" />
      <Routes>
        <Route path={ROUTES.LOGIN} element={<LoginPage />} />
        <Route path={ROUTES.PRIVACY} element={<PrivacyPage />} />
        <Route path="/" element={<AuthGuard><MasterLayout /></AuthGuard>}>
          <Route index element={<Navigate to={ROUTES.HOME} replace />} />
          <Route path={ROUTES.HOME.slice(1)} element={<HomePage />} />
          <Route path={ROUTES.DASHBOARD.slice(1)} element={<DashboardPage />} />
          <Route path={ROUTES.FLASHCARD.slice(1)} element={<FlashcardPage />} />
          <Route path={ROUTES.MATERIALS.slice(1)} element={<MaterialsPage />} />
          <Route path={`${ROUTES.MATERIAL_DETAIL.slice(1)}/:id`} element={<MaterialDetailPage />} />
          <Route path={ROUTES.STATS.slice(1)} element={<StatsPage />} />
          <Route path={ROUTES.TASKS.slice(1)} element={<TasksPage />} />
          <Route path={`${ROUTES.DOC.slice(1)}/:id`} element={<DocPage />} />
          <Route path={ROUTES.SETTINGS.slice(1)} element={<SettingsPage />} />
          <Route path={ROUTES.PRACTICE.slice(1)} element={<PracticePage />} />
          <Route path={ROUTES.WRONG_NOTES.slice(1)} element={<Navigate to={ROUTES.WRONG_NOTE_SUMMARY} replace />} />
          <Route path={ROUTES.WRONG_NOTE_SUMMARY.slice(1)} element={<WrongNoteSummaryPage />} />
          <Route path={ROUTES.WEAKNESS.slice(1)} element={<Navigate to={ROUTES.WRONG_NOTE_SUMMARY} replace />} />
          <Route path={ROUTES.KNOWLEDGE.slice(1)} element={<KnowledgeGraphPage />} />
          <Route path={`${ROUTES.KNOWLEDGE.slice(1)}/:subjectId`} element={<KnowledgeGraphPage />} />
          <Route path={ROUTES.TEXTBOOK.slice(1)} element={<TextbookPage />} />
          <Route path={`${ROUTES.TEXTBOOK.slice(1)}/:subjectId`} element={<TextbookPage />} />
          <Route path={`${ROUTES.TEXTBOOK.slice(1)}/:subjectId/:nodeId`} element={<TextbookPage />} />
          <Route path={ROUTES.LEARNING_HUB.slice(1)} element={<LearningHubPage />} />
          <Route path={ROUTES.BREAKTHROUGH.slice(1)} element={<BreakthroughPage />} />
          <Route path={ROUTES.MOCK_EXAM.slice(1)} element={<MockExamPage />} />
          <Route path={ROUTES.PRACTICE_RESULT.slice(1)} element={<PracticeResultPage />} />
          <Route path={ROUTES.PROFILE.slice(1)} element={<ProfilePage />} />
          <Route path={ROUTES.ADMIN.slice(1)} element={<AdminDashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
    </ErrorBoundary>
  );
}
