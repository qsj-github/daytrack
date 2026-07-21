import { useState } from 'react';
import { Sparkles, Loader2, User, LogIn, LogOut, Crown, Gift, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/services/api';

export function SettingsPage() {
  const navigate = useNavigate();
  const { currentUser, isAuthenticated, isPaid, token, isLoading: authLoading, syncLogin, syncRegister, logout, checkPaymentStatus } = useAuthStore();

  // Auth form state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [activationResult, setActivationResult] = useState<string | null>(null);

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
              <div className="p-4 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 rounded-2xl border border-amber-200 dark:border-amber-800">
                <div className="flex items-center gap-2 mb-3">
                  <Crown size={16} className="text-amber-500" />
                  <h4 className="text-sm font-bold text-amber-700 dark:text-amber-300">升级到付费版</h4>
                </div>
                <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">解锁无限刷题、无限错题本、AI 无限解析</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={activationCode}
                    onChange={(e) => setActivationCode(e.target.value)}
                    placeholder="输入激活码"
                    className="flex-1 px-3 py-2 bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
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
                    className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 disabled:from-gray-300 disabled:to-gray-300 text-white text-xs font-bold rounded-xl transition-all disabled:cursor-not-allowed shadow-sm"
                  >
                    <Gift size={14} className="inline mr-1" />激活
                  </button>
                </div>
                {activationResult && (
                  <p className={`text-xs mt-2 ${activationResult.includes('成功') ? 'text-green-600' : 'text-red-500'}`}>
                    {activationResult}
                  </p>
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
    </div>
  );
}
