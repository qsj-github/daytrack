import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Inbox, ChevronDown, ChevronRight, MessageSquare, Bug, Users, ScrollText, Network } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/services/api';
import { AdminUsersPanel, AdminAuditPanel } from '@/components/admin/AdminPanels';
import { AdminKnowledgePanel } from '@/components/admin/AdminKnowledgePanel';
import type { BugFeedback, FeedbackTimeRange, AdminErrorReport } from '@/types';

const TIME_RANGES: { key: FeedbackTimeRange; label: string }[] = [
  { key: 'today', label: '今天' },
  { key: '7d', label: '7天' },
  { key: '30d', label: '30天' },
  { key: 'all', label: '全部' },
];

type AdminTab = 'feedback' | 'errors' | 'users' | 'audit' | 'knowledge';

const KIND_LABELS: Record<string, string> = {
  'window-error': 'JS 异常',
  'unhandledrejection': '未捕获 Promise',
  'errorboundary': '渲染崩溃',
  'server-error': '服务端异常',
};

/** 错误上报卡片：message + 可折叠 stack + kind/版本/用户/时间 */
function ErrorReportCard({ report }: { report: AdminErrorReport }) {
  const [stackOpen, setStackOpen] = useState(false);

  return (
    <div
      className="p-4 rounded-xl border"
      style={{
        backgroundColor: 'var(--color-background)',
        borderColor: 'var(--color-hairline)',
      }}
    >
      <p
        className="whitespace-pre-wrap break-words font-medium"
        style={{ color: 'var(--color-error)' }}
      >
        {report.message}
      </p>

      {report.stack && (
        <button
          onClick={() => setStackOpen((v) => !v)}
          className="mt-2 inline-flex items-center gap-1 text-caption"
          style={{ color: 'var(--color-steel)' }}
        >
          {stackOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {stackOpen ? '收起堆栈' : '展开堆栈'}
        </button>
      )}
      {report.stack && stackOpen && (
        <pre
          className="mt-2 p-3 rounded-lg overflow-x-auto text-caption whitespace-pre-wrap break-all max-h-64"
          style={{
            backgroundColor: 'var(--color-canvas)',
            color: 'var(--color-steel)',
          }}
        >
          {report.stack}
        </pre>
      )}

      <div
        className="flex flex-wrap items-center gap-3 mt-3 pt-3 border-t text-caption"
        style={{
          borderColor: 'var(--color-hairline)',
          color: 'var(--color-steel)',
        }}
      >
        <span className="px-1.5 py-0.5 rounded font-medium" style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}>
          {KIND_LABELS[report.kind] ?? report.kind}
        </span>
        <span>v{report.app_version ?? '—'}</span>
        <span>user: {report.username ?? '匿名'}</span>
        <span>·</span>
        <span>{report.created_at ? new Date(report.created_at).toLocaleString('zh-CN') : '—'}</span>
      </div>
      {report.page_url && (
        <p className="mt-1 truncate text-caption" style={{ color: 'var(--color-muted)' }} title={report.page_url}>
          {report.page_url}
        </p>
      )}
    </div>
  );
}

export function AdminDashboard() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.currentUser);
  const [tab, setTab] = useState<AdminTab>('feedback');
  const [feedbacks, setFeedbacks] = useState<BugFeedback[]>([]);
  const [errorReports, setErrorReports] = useState<AdminErrorReport[]>([]);
  const [total, setTotal] = useState(0);
  const [range, setRange] = useState<FeedbackTimeRange>('7d');
  const [loading, setLoading] = useState(true);

  // useAuthStore 的 User 类型只有 role 字段，没有 isAdmin
  const isAdmin = currentUser?.role === 'admin';
  // 时间范围筛选仅对反馈/错误两类有意义；用户/审计面板自带分页
  const showRangeFilter = tab === 'feedback' || tab === 'errors';

  useEffect(() => {
    if (!isAdmin) return;
    setLoading(true);
    const onDone =
      <T,>(setter: (items: T[]) => void, res: { items: T[]; total: number }) => {
        setter(res.items);
        setTotal(res.total);
      };
    const request: Promise<void> =
      tab === 'feedback'
        ? api
            .getFeedbacks({ range })
            .then((res) => onDone(setFeedbacks, res))
            .catch(() => { setFeedbacks([]); setTotal(0); })
        : api
            .getErrorReports({ range })
            .then((res) => onDone(setErrorReports, res))
            .catch(() => { setErrorReports([]); setTotal(0); });
    request.finally(() => setLoading(false));
  }, [isAdmin, range, tab]);

  // 非 admin 显示权限不足
  if (!isAdmin) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: 'var(--color-surface-soft)' }}
      >
        <div
          className="text-center rounded-2xl shadow-xl p-10 max-w-md mx-4 border"
          style={{
            backgroundColor: 'var(--color-background)',
            borderColor: 'var(--color-hairline)',
          }}
        >
          <div className="text-6xl mb-6">🔒</div>
          <h1
            className="text-2xl font-bold mb-3"
            style={{ color: 'var(--color-ink)' }}
          >
            权限不足
          </h1>
          <p className="mb-6" style={{ color: 'var(--color-steel)' }}>
            需要管理员权限才能访问
          </p>
          <button onClick={() => navigate('/')} className="btn-primary">
            返回首页
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--color-surface-soft)' }}>
      {/* Header */}
      <header
        className="backdrop-blur-xl border-b sticky top-0 z-50"
        style={{
          backgroundColor: 'rgba(255,255,255,0.7)',
          borderColor: 'var(--color-hairline)',
        }}
      >
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">👑</span>
            <h1 className="text-xl font-bold" style={{ color: 'var(--color-ink)' }}>
              管理后台
            </h1>
          </div>
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-1 px-3 py-2 text-sm rounded-lg transition-colors hover:bg-[var(--color-hairline-soft)]"
            style={{ color: 'var(--color-steel)' }}
          >
            <ArrowLeft size={14} />
            返回前台
          </button>
        </div>
      </header>

      {/* Tab 切换：反馈 / 错误上报 / 用户管理 / 审计日志 */}
      <div className="max-w-5xl mx-auto px-6 pt-4 flex items-center gap-2 flex-wrap">
        <button
          onClick={() => setTab('feedback')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors"
          style={{
            backgroundColor: tab === 'feedback' ? 'var(--color-primary)' : 'transparent',
            color: tab === 'feedback' ? '#fff' : 'var(--color-steel)',
          }}
        >
          <MessageSquare size={13} />
          用户反馈
        </button>
        <button
          onClick={() => setTab('errors')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors"
          style={{
            backgroundColor: tab === 'errors' ? 'var(--color-primary)' : 'transparent',
            color: tab === 'errors' ? '#fff' : 'var(--color-steel)',
          }}
        >
          <Bug size={13} />
          错误上报
        </button>
        <button
          onClick={() => setTab('users')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors"
          style={{
            backgroundColor: tab === 'users' ? 'var(--color-primary)' : 'transparent',
            color: tab === 'users' ? '#fff' : 'var(--color-steel)',
          }}
        >
          <Users size={13} />
          用户管理
        </button>
        <button
          onClick={() => setTab('audit')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors"
          style={{
            backgroundColor: tab === 'audit' ? 'var(--color-primary)' : 'transparent',
            color: tab === 'audit' ? '#fff' : 'var(--color-steel)',
          }}
        >
          <ScrollText size={13} />
          审计日志
        </button>
        <button
          onClick={() => setTab('knowledge')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors"
          style={{
            backgroundColor: tab === 'knowledge' ? 'var(--color-primary)' : 'transparent',
            color: tab === 'knowledge' ? '#fff' : 'var(--color-steel)',
          }}
        >
          <Network size={13} />
          知识节点
        </button>
      </div>

      {/* 筛选栏（仅反馈/错误两类有时间范围） */}
      {showRangeFilter && (
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-2">
          {TIME_RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className="px-3 py-1.5 text-sm rounded-md transition-colors"
              style={{
                backgroundColor: range === r.key ? 'var(--color-primary)' : 'transparent',
                color: range === r.key ? '#fff' : 'var(--color-steel)',
              }}
            >
              {r.label}
            </button>
          ))}
          <span className="ml-auto text-sm" style={{ color: 'var(--color-steel)' }}>
            共 {total} 条
          </span>
        </div>
      )}

      {/* 列表 */}
      <main className="max-w-5xl mx-auto px-6 pb-8 space-y-3">
        {tab === 'users' ? (
          <AdminUsersPanel />
        ) : tab === 'audit' ? (
          <AdminAuditPanel />
        ) : tab === 'knowledge' ? (
          <AdminKnowledgePanel />
        ) : loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 rounded-xl animate-pulse"
                style={{ backgroundColor: 'var(--color-hairline-soft)' }}
              />
            ))}
          </div>
        ) : tab === 'feedback' ? (
          feedbacks.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center py-20 rounded-xl border"
              style={{ borderColor: 'var(--color-hairline)' }}
            >
              <Inbox size={48} style={{ color: 'var(--color-steel)' }} />
              <p className="mt-3" style={{ color: 'var(--color-steel)' }}>
                暂无反馈
              </p>
            </div>
          ) : (
            feedbacks.map((fb) => (
              <div
                key={fb.id}
                className="p-4 rounded-xl border"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-hairline)',
                }}
              >
                <p
                  className="whitespace-pre-wrap break-words"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {fb.content}
                </p>
                <div
                  className="flex items-center gap-3 mt-3 pt-3 border-t text-caption"
                  style={{
                    borderColor: 'var(--color-hairline)',
                    color: 'var(--color-steel)',
                  }}
                >
                  <span>user:</span>
                  <span>{fb.username}</span>
                  <span>·</span>
                  <span>{new Date(fb.created_at).toLocaleString('zh-CN')}</span>
                </div>
              </div>
            ))
          )
        ) : errorReports.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center py-20 rounded-xl border"
            style={{ borderColor: 'var(--color-hairline)' }}
          >
            <Inbox size={48} style={{ color: 'var(--color-steel)' }} />
            <p className="mt-3" style={{ color: 'var(--color-steel)' }}>
              暂无错误上报
            </p>
          </div>
        ) : (
          errorReports.map((report) => <ErrorReportCard key={report.id} report={report} />)
        )}
      </main>
    </div>
  );
}
