/**
 * 管理后台 - 用户管理 / 审计日志面板。
 * 补齐后端已有但前端未消费的 4 组能力中的 2 组（users/status/audit-logs；
 * knowledge-tree CRUD 属内容管理，另行排期）。
 */
import { useCallback, useEffect, useState } from 'react';
import { Inbox, ChevronLeft, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '@/services/api';
import type { AdminUserRow, AdminAuditLogRow } from '@/types';

const PAGE_SIZE = 20;

function EmptyState({ text }: { text: string }) {
  return (
    <div
      className="flex flex-col items-center justify-center py-20 rounded-xl border"
      style={{ borderColor: 'var(--color-hairline)' }}
    >
      <Inbox size={48} style={{ color: 'var(--color-steel)' }} />
      <p className="mt-3" style={{ color: 'var(--color-steel)' }}>
        {text}
      </p>
    </div>
  );
}

function Pager({ total, skip, onPage }: { total: number; skip: number; onPage: (next: number) => void }) {
  return (
    <div className="flex items-center justify-end gap-2 pb-2 text-sm" style={{ color: 'var(--color-steel)' }}>
      <span>共 {total} 条</span>
      <button
        onClick={() => onPage(Math.max(0, skip - PAGE_SIZE))}
        disabled={skip === 0}
        className="p-1 rounded-md transition-colors disabled:opacity-30 hover:bg-[var(--color-hairline-soft)]"
        aria-label="上一页"
      >
        <ChevronLeft size={16} />
      </button>
      <button
        onClick={() => onPage(skip + PAGE_SIZE)}
        disabled={skip + PAGE_SIZE >= total}
        className="p-1 rounded-md transition-colors disabled:opacity-30 hover:bg-[var(--color-hairline-soft)]"
        aria-label="下一页"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

export function AdminUsersPanel() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // 搜索输入 300ms 防抖
    const timer = setTimeout(() => {
      api
        .getAdminUsers({ skip, search: search || undefined })
        .then((res) => { if (!cancelled) { setUsers(res.users); setTotal(res.total); } })
        .catch(() => { if (!cancelled) { setUsers([]); setTotal(0); } })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [skip, search]);

  const handleToggle = useCallback(async (user: AdminUserRow) => {
    const action = user.is_active ? '禁用' : '启用';
    if (!window.confirm(`确定${action}用户 "${user.username}"？`)) return;
    try {
      await api.updateUserStatus(user.id, !user.is_active);
      toast.success(`已${action}用户 ${user.username}`);
      const res = await api.getAdminUsers({ skip, search: search || undefined });
      setUsers(res.users);
      setTotal(res.total);
    } catch (err) {
      // 禁用自己等场景：后端 400 detail 直出
      toast.error(err instanceof Error ? err.message : `${action}失败，请稍后重试`);
    }
  }, [skip, search]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={searchInput}
          onChange={(e) => { setSearchInput(e.target.value); setSkip(0); }}
          onKeyDown={(e) => { if (e.key === 'Enter') setSearch(searchInput.trim()); }}
          onBlur={() => setSearch(searchInput.trim())}
          placeholder="搜索用户名/昵称..."
          className="input-field max-w-xs"
        />
      </div>
      <Pager total={total} skip={skip} onPage={setSkip} />
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
          ))}
        </div>
      ) : users.length === 0 ? (
        <EmptyState text="没有匹配的用户" />
      ) : (
        <div className="space-y-2">
          {users.map((u) => (
            <div
              key={u.id}
              className="flex items-center gap-3 p-4 rounded-xl border"
              style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-hairline)' }}
            >
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate" style={{ color: 'var(--color-ink)' }}>
                  {u.username}
                  {u.is_admin && (
                    <span
                      className="ml-2 px-1.5 py-0.5 rounded text-micro-upper align-middle"
                      style={{ backgroundColor: 'var(--card-tint-yellow-bold)', color: 'var(--color-charcoal)' }}
                    >
                      Admin
                    </span>
                  )}
                </p>
                <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>
                  {u.nickname || '—'} · 注册于 {u.created_at ? new Date(u.created_at).toLocaleDateString('zh-CN') : '—'}
                </p>
              </div>
              <span
                className="px-2 py-0.5 rounded text-caption font-medium"
                style={
                  u.is_active
                    ? { backgroundColor: 'var(--card-tint-mint)', color: 'var(--color-success)' }
                    : { backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }
                }
              >
                {u.is_active ? '正常' : '已禁用'}
              </span>
              <button
                onClick={() => handleToggle(u)}
                className="px-3 py-1.5 text-caption-bold rounded-md transition-colors"
                style={{
                  backgroundColor: u.is_active ? 'var(--card-tint-rose)' : 'var(--card-tint-mint)',
                  color: u.is_active ? 'var(--color-error)' : 'var(--color-success)',
                }}
              >
                {u.is_active ? '禁用' : '启用'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const ACTION_LABELS: Record<string, string> = {
  update_user_status: '变更用户状态',
  create_knowledge_node: '新增知识节点',
  update_knowledge_node: '重命名知识节点',
  delete_knowledge_node: '删除知识节点',
};

export function AdminAuditPanel() {
  const [logs, setLogs] = useState<AdminAuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getAuditLogs({ skip })
      .then((res) => { if (!cancelled) { setLogs(res.logs); setTotal(res.total); } })
      .catch(() => { if (!cancelled) { setLogs([]); setTotal(0); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [skip]);

  return (
    <div className="space-y-3">
      <Pager total={total} skip={skip} onPage={setSkip} />
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
          ))}
        </div>
      ) : logs.length === 0 ? (
        <EmptyState text="暂无审计日志" />
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <div
              key={log.id}
              className="p-4 rounded-xl border"
              style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-hairline)' }}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="px-1.5 py-0.5 rounded text-caption font-medium"
                  style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
                >
                  {ACTION_LABELS[log.action] ?? log.action}
                </span>
                <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
                  {log.admin_username} → {log.target_type}#{log.target_id}
                </span>
                <span className="ml-auto text-caption" style={{ color: 'var(--color-steel)' }}>
                  {log.created_at ? new Date(log.created_at).toLocaleString('zh-CN') : '—'}
                </span>
              </div>
              {log.detail && (
                <pre
                  className="mt-2 p-2 rounded-md text-caption overflow-x-auto max-h-24"
                  style={{ backgroundColor: 'var(--color-canvas)', color: 'var(--color-steel)' }}
                >
                  {JSON.stringify(log.detail, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
