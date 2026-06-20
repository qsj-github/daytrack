import { useState, useEffect, useCallback } from 'react';
import { api } from '@/services/api';
import toast from 'react-hot-toast';

interface UserItem {
  id: number;
  username: string;
  nickname: string;
  is_admin: boolean;
  is_active: boolean;
  created_at: string;
}

interface UsersResponse {
  users: UserItem[];
  total: number;
}

export default function AdminUsers() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const fetchUsers = useCallback(async () => {
    try {
      const params = new URLSearchParams({ skip: String((page - 1) * pageSize), limit: String(pageSize) });
      if (search) params.set('search', search);
      const data = await api.get<UsersResponse>(`/api/admin/users?${params}`);
      setUsers(data.users);
      setTotal(data.total);
    } catch {
      toast.error('加载用户失败');
    }
  }, [page, search]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const toggleStatus = async (userId: number, isActive: boolean) => {
    try {
      await api.put(`/api/admin/users/${userId}/status`, { is_active: !isActive });
      toast.success(isActive ? '已禁用' : '已启用');
      fetchUsers();
    } catch {
      toast.error('操作失败');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-white">用户管理</h2>
        <span className="text-sm text-gray-500 dark:text-gray-400">共 {total} 人</span>
      </div>

      <input
        type="text"
        placeholder="搜索用户名或昵称..."
        value={search}
        onChange={e => { setSearch(e.target.value); setPage(1); }}
        className="w-full max-w-md px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
      />

      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-700/50">
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">用户名</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">昵称</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">角色</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">状态</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">注册时间</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {users.map(user => (
                <tr key={user.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                  <td className="px-6 py-4 text-sm font-medium text-gray-800 dark:text-white">{user.username}</td>
                  <td className="px-6 py-4 text-sm text-gray-600 dark:text-gray-300">{user.nickname || '-'}</td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${user.is_admin ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'}`}>
                      {user.is_admin ? '👑 管理员' : '👤 普通'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${user.is_active ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400'}`}>
                      {user.is_active ? '✅ 活跃' : '🚫 禁用'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">
                    {new Date(user.created_at).toLocaleDateString('zh-CN')}
                  </td>
                  <td className="px-6 py-4">
                    <button
                      onClick={() => toggleStatus(user.id, user.is_active)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${user.is_active ? 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400' : 'bg-green-50 text-green-600 hover:bg-green-100 dark:bg-green-900/20 dark:text-green-400'}`}
                    >
                      {user.is_active ? '禁用' : '启用'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {total > pageSize && (
          <div className="flex items-center justify-between px-6 py-4 bg-gray-50 dark:bg-gray-700/30 border-t border-gray-100 dark:border-gray-700">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="px-4 py-2 text-sm rounded-lg bg-white dark:bg-gray-800 border disabled:opacity-50">上一页</button>
            <span className="text-sm text-gray-500 dark:text-gray-400">第 {page} 页 / 共 {Math.ceil(total / pageSize)} 页</span>
            <button onClick={() => setPage(p => p + 1)} disabled={page * pageSize >= total} className="px-4 py-2 text-sm rounded-lg bg-white dark:bg-gray-800 border disabled:opacity-50">下一页</button>
          </div>
        )}
      </div>
    </div>
  );
}
