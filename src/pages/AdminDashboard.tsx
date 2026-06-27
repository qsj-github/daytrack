import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Inbox } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/services/api';
import type { BugFeedback, FeedbackTimeRange } from '@/types';

const TIME_RANGES: { key: FeedbackTimeRange; label: string }[] = [
  { key: 'today', label: '今天' },
  { key: '7d', label: '7天' },
  { key: '30d', label: '30天' },
  { key: 'all', label: '全部' },
];

export function AdminDashboard() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.currentUser);
  const [feedbacks, setFeedbacks] = useState<BugFeedback[]>([]);
  const [total, setTotal] = useState(0);
  const [range, setRange] = useState<FeedbackTimeRange>('7d');
  const [loading, setLoading] = useState(true);

  // useAuthStore 的 User 类型只有 role 字段，没有 isAdmin
  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    if (!isAdmin) return;
    setLoading(true);
    api
      .getFeedbacks({ range })
      .then((res) => {
        setFeedbacks(res.items);
        setTotal(res.total);
      })
      .catch(() => {
        setFeedbacks([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [isAdmin, range]);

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
              管理后台 — 反馈管理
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

      {/* 筛选栏 */}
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

      {/* 列表 */}
      <main className="max-w-5xl mx-auto px-6 pb-8 space-y-3">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 rounded-xl animate-pulse"
                style={{ backgroundColor: 'var(--color-hairline-soft)' }}
              />
            ))}
          </div>
        ) : feedbacks.length === 0 ? (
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
        )}
      </main>
    </div>
  );
}
