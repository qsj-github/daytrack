import { useState } from 'react';
import { Sparkles, Loader2, User, LogIn, LogOut, Crown, Gift, ArrowLeft, Download, Trash2, Coffee } from 'lucide-react';
import { DonationDialog } from '@/components/DonationDialog';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/services/api';
import { FEATURE_FLAGS } from '@/config/featureFlags';

export function SettingsPage() {
  const navigate = useNavigate();
  const { currentUser, isAuthenticated, isPaid, token, isLoading: authLoading, syncLogin, syncRegister, logout, checkPaymentStatus } = useAuthStore();

  // Auth form state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [activationResult, setActivationResult] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [donateOpen, setDonateOpen] = useState(false);

  const handleExportData = async () => {
    if (!currentUser) return;
    setExporting(true);
    try {
      const blob = await api.get<Blob>('/api/user/export', { responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daytrack-export-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // 延迟 revoke：立即吊销会导致部分浏览器（Firefox/Safari）下载中断
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (err) {
      alert('导出失败: ' + (err instanceof Error ? err.message : '未知错误'));
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      await api.delete('/api/user', { password: deleteConfirm });
      logout();
      navigate('/');
    } catch (err) {
      alert('删除失败: ' + (err instanceof Error ? err.message : '未知错误'));
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-8 space-y-6">
      {/* 返回按钮 */}
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-1.5 text-caption-bold transition-colors hover:opacity-70"
        style={{ color: 'var(--color-steel)' }}
      >
        <ArrowLeft size={16} />
        返回
      </button>

      {/* 页面标题 */}
      <div className="mb-8">
        <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">设置</h2>
        <p className="text-sm text-gray-400 mt-1">配置应用偏好和账户信息</p>
      </div>

      {/* ========== AI 助手说明区块 ========== */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-sm space-y-3">
        {/* 区块标题 */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/30 rounded-xl flex items-center justify-center">
            <Sparkles size={20} className="text-primary-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">AI 助手</h3>
            <p className="text-xs text-gray-400">智能辅导与解析服务</p>
          </div>
        </div>

        {/* 说明文本 */}
        <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
          AI 服务由后端统一管理，无需前端配置 API Key。所有 AI 调用（错题解析、智能出题、资料总结、知识问答等）均通过后端编排自动完成。
        </p>
      </section>

      {/* ========== 账户管理区块 ========== */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/30 rounded-xl flex items-center justify-center">
            <User size={20} className="text-amber-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">账户 & 付费</h3>
            <p className="text-xs text-gray-400">云同步与付费功能</p>
          </div>
        </div>

        {isAuthenticated && token ? (
          <>
            <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800/50 rounded-2xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gradient-to-br from-amber-400 to-orange-600 rounded-xl flex items-center justify-center text-white font-bold text-sm">
                  {currentUser?.username?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div>
                  <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{currentUser?.username}</p>
                  <p className="text-xs text-gray-400">
                    {isPaid ? '✅ 付费用户' : '🔓 免费用户'}
                    {isPaid && currentUser?.id && (
                      <button onClick={checkPaymentStatus} className="ml-2 text-[10px] text-primary-500 underline">刷新状态</button>
                    )}
                  </p>
                </div>
              </div>
              <button onClick={logout} className="flex items-center gap-1.5 px-3 py-2 bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400 text-xs font-bold rounded-xl hover:bg-gray-300 dark:hover:bg-gray-600 transition-all">
                <LogOut size={12} /> 退出
              </button>
            </div>

            {!isPaid && (
              <div className="p-4 bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-900/20 dark:to-teal-900/20 rounded-2xl border border-emerald-200 dark:border-emerald-800">
                <div className="flex items-center gap-2 mb-3">
                  <Crown size={16} className="text-emerald-500" />
                  <h4 className="text-sm font-bold text-emerald-700 dark:text-emerald-300">🎉 公测进行中</h4>
                </div>
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mb-2">
                  公测期间所有功能免费开放使用，包括 AI 解析、智能出题、错题诊断等全部高级特性
                </p>
                {FEATURE_FLAGS.ENABLE_PAYMENT && (
                  <div className="flex gap-2 mt-3">
                    <input
                      type="text"
                      value={activationCode}
                      onChange={(e) => setActivationCode(e.target.value)}
                      placeholder="输入激活码"
                      className="flex-1 px-3 py-2 bg-white dark:bg-gray-900 border border-emerald-200 dark:border-emerald-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      onClick={async () => {
                        try {
                          const res = await api.post<{ success: boolean; paid_until: string }>('/api/payment/activate', { code: activationCode });
                          if (res.success) {
                            setActivationResult('激活成功！到期日: ' + res.paid_until);
                            checkPaymentStatus();
                          }
                        } catch (err) {
                          setActivationResult('激活失败: ' + (err instanceof Error ? err.message : '未知错误'));
                        }
                      }}
                      disabled={!activationCode}
                      className="px-4 py-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 disabled:from-gray-300 disabled:to-gray-300 text-white text-xs font-bold rounded-xl transition-all disabled:cursor-not-allowed shadow-sm"
                    >
                      <Gift size={14} className="inline mr-1" />激活
                    </button>
                  </div>
                )}
                {activationResult && FEATURE_FLAGS.ENABLE_PAYMENT && (
                  <p className={`text-xs mt-2 ${activationResult.includes('成功') ? 'text-green-600' : 'text-red-500'}`}>
                    {activationResult}
                  </p>
                )}
              </div>
            )}

            {/* 数据管理区域 */}
            {(FEATURE_FLAGS.ENABLE_DATA_EXPORT || FEATURE_FLAGS.ENABLE_ACCOUNT_DELETION) && (
              <div className="pt-4 border-t border-gray-100 dark:border-gray-800 space-y-3">
                <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">数据管理</h4>
                {FEATURE_FLAGS.ENABLE_DATA_EXPORT && (
                  <button
                    onClick={handleExportData}
                    disabled={exporting}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 text-xs font-medium rounded-xl transition-all disabled:opacity-50"
                  >
                    {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    {exporting ? '导出中...' : '导出我的数据'}
                  </button>
                )}
                {FEATURE_FLAGS.ENABLE_ACCOUNT_DELETION && (
                  <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-xl border border-red-100 dark:border-red-900/30">
                    <p className="text-xs text-red-600 dark:text-red-400 mb-2">
                      <strong>危险操作：</strong>删除账户将永久清除您的所有数据，此操作不可恢复。请输入密码确认。
                    </p>
                    <input
                      type="password"
                      value={deleteConfirm}
                      onChange={(e) => setDeleteConfirm(e.target.value)}
                      placeholder="输入密码确认删除"
                      className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-red-200 dark:border-red-800 rounded-lg text-xs mb-2 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                    <button
                      onClick={handleDeleteAccount}
                      disabled={deleting || !deleteConfirm}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-red-500 hover:bg-red-600 disabled:bg-gray-300 text-white text-xs font-bold rounded-lg transition-all disabled:cursor-not-allowed"
                    >
                      {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      {deleting ? '删除中...' : '永久删除账户'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-2">
              <button
                onClick={() => setAuthMode('login')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${authMode === 'login' ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}
              >
                登录
              </button>
              <button
                onClick={() => setAuthMode('register')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${authMode === 'register' ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'}`}
              >
                注册
              </button>
            </div>

            <input
              type="text"
              value={authUsername}
              onChange={(e) => setAuthUsername(e.target.value)}
              placeholder="用户名"
              className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <input
              type="password"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="密码（至少 6 位）"
              className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              onClick={async () => {
                const fn = authMode === 'login' ? syncLogin : syncRegister;
                await fn(authUsername, authPassword);
                setAuthUsername('');
                setAuthPassword('');
              }}
              disabled={authLoading || !authUsername || !authPassword}
              className="w-full py-2.5 bg-primary-600 hover:bg-primary-700 disabled:from-gray-300 disabled:to-gray-300 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed shadow-sm"
            >
              {authLoading ? (
                <span className="flex items-center justify-center gap-2"><Loader2 size={14} className="animate-spin" />处理中...</span>
              ) : (
                <span className="flex items-center justify-center gap-2"><LogIn size={14} />{authMode === 'login' ? '登录' : '注册'}</span>
              )}
            </button>
            <p className="text-[10px] text-gray-400 text-center">
              登录后可同步错题数据到云端，多设备共享
            </p>
          </div>
        )}
      </section>

      {/* ========== 支持项目区块 ========== */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-3xl border border-gray-100 dark:border-gray-800 shadow-sm space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/30 rounded-xl flex items-center justify-center">
            <Coffee size={20} className="text-amber-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">支持项目</h3>
            <p className="text-xs text-gray-400">项目免费，欢迎自愿打赏</p>
          </div>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
          DayTrack 公测期间完全免费，所有高级功能无门槛开放。如果它帮助了你，欢迎扫码打赏支持作者。
        </p>
        <button
          onClick={() => setDonateOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 text-xs font-bold rounded-xl hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-all"
        >
          <Coffee size={14} /> 打赏支持
        </button>
      </section>

      <DonationDialog open={donateOpen} onClose={() => setDonateOpen(false)} />
    </div>
  );
}
