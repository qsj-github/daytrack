import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { validatePassword } from '@/services/api';
import { checkUnclaimedLocalData, mergeLocalDataIntoCurrentUser } from '@/services/localDataMerge';
import { pullPracticeRecords } from '@/services/sync/practicePull';
import { pullEntities } from '@/services/sync/entitySync';
import { syncMockExamResultsInBackground } from '@/services/mockExamResultService';

export function LoginPage() {
  const { login, register, isAuthenticated, isLoading } = useAuthStore();
  const navigate = useNavigate();

  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // 非null 时展示"并入未登录数据"对话框,并暂缓登录成功后的自动跳转
  const [mergePromptCount, setMergePromptCount] = useState<number | null>(null);

  useEffect(() => {
    if (isAuthenticated && mergePromptCount === null) {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, mergePromptCount, navigate]);

  const pwdError = isRegisterMode && password ? validatePassword(password) : null;
  const confirmError = isRegisterMode && confirmPassword && password !== confirmPassword ? '两次密码不一致' : null;
  const canSubmit = username.trim() && password.trim() && (!isRegisterMode || (!pwdError && password === confirmPassword));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    if (isRegisterMode) {
      await register(username.trim(), password, nickname.trim() || undefined);
    } else {
      await login(username.trim(), password);
    }

    // 登录/注册成功后检查是否存在未登录期间产生的本地数据,由用户决定是否并入
    if (useAuthStore.getState().isAuthenticated) {
      // 异步拉取云端历史记录（force 绕过 24h 节流；静默容错，不阻塞跳转/合并流程）
      void pullPracticeRecords({ force: true });
      // 同步恢复可变学习实体（补弱计划/笔记/标记，force 绕过 1h 节流）
      void pullEntities({ force: true });
      // 同步恢复模考整卷成绩（push 本地 + pull 补缺失，换设备恢复续评进度）
      void syncMockExamResultsInBackground({ force: true });
      try {
        const count = await checkUnclaimedLocalData();
        if (count > 0) {
          setMergePromptCount(count);
          return;
        }
      } catch {
        // 检查失败不阻塞登录流程
      }
    }
  };

  const handleMerge = async () => {
    const userId = String(useAuthStore.getState().currentUser?.id ?? '');
    if (userId) {
      try {
        await mergeLocalDataIntoCurrentUser(userId);
      } catch {
        // 合并失败也继续进入应用,数据留在 'main' 名下下次再问
      }
    }
    setMergePromptCount(null); // 触发 useEffect 跳转
  };

  return (
    <div className="min-h-screen w-screen flex items-center justify-center" style={{ backgroundColor: 'var(--color-surface)' }}>
      <div className="w-full max-w-md mx-4">
        {/* Logo */}
        <div className="flex flex-col items-center mb-10">
          <div className="w-12 h-12 rounded-lg flex items-center justify-center mb-4" style={{ backgroundColor: 'var(--color-primary)' }}>
            <GraduationCap size={24} className="text-white" />
          </div>
          <h1 className="text-h3 tracking-tight" style={{ color: 'var(--color-ink)' }}>DayTrack</h1>
          <p className="text-body-sm mt-1" style={{ color: 'var(--color-steel)' }}>学习中心 · 追踪你的成长</p>
        </div>

        <div className="card-base !p-8" style={{ boxShadow: 'var(--shadow-card-hover)' }}>
          <h2 className="text-h5 mb-6 text-center" style={{ color: 'var(--color-ink)' }}>
            {isRegisterMode ? '创建账号' : '欢迎登录'}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-micro-upper mb-1.5" style={{ color: 'var(--color-steel)' }}>
                用户名
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="输入用户名"
                className="input-field w-full"
                autoComplete="username"
                required
              />
            </div>

            {isRegisterMode && (
              <div>
                <label className="block text-micro-upper mb-1.5" style={{ color: 'var(--color-steel)' }}>
                  昵称
                </label>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="你的显示名称（可选）"
                  className="input-field w-full"
                />
              </div>
            )}

            <div>
              <label className="block text-micro-upper mb-1.5" style={{ color: 'var(--color-steel)' }}>
                密码{isRegisterMode ? '（至少8位，包含字母和数字）' : ''}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isRegisterMode ? '设置密码' : '输入密码'}
                  className="input-field w-full pr-10"
                  autoComplete={isRegisterMode ? 'new-password' : 'current-password'}
                  minLength={isRegisterMode ? 8 : undefined}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--color-steel)' }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {pwdError && (
                <p className="text-caption mt-1" style={{ color: 'var(--color-error)' }}>{pwdError}</p>
              )}
            </div>

            {isRegisterMode && (
              <div>
                <label className="block text-micro-upper mb-1.5" style={{ color: 'var(--color-steel)' }}>
                  确认密码
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="再次输入密码"
                  className="input-field w-full"
                  style={{
                    borderColor: confirmError ? 'var(--color-error)' : undefined,
                  }}
                  autoComplete="new-password"
                  required
                />
                {confirmError && (
                  <p className="text-caption mt-1" style={{ color: 'var(--color-error)' }}>{confirmError}</p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || !canSubmit}
              className="btn-primary w-full !justify-center"
            >
              {isLoading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  {isRegisterMode ? '注册中...' : '登录中...'}
                </>
              ) : (
                isRegisterMode ? '注册' : '登录'
              )}
            </button>
          </form>

          <div className="text-center mt-6 pt-4" style={{ borderTop: '1px solid var(--color-hairline)' }}>
            <p className="text-body-sm" style={{ color: 'var(--color-steel)' }}>
              {isRegisterMode ? '已有账号？' : '没有账号？'}
              <button
                onClick={() => {
                  setIsRegisterMode(!isRegisterMode);
                  setConfirmPassword('');
                  setNickname('');
                }}
                className="text-body-sm-medium ml-1"
                style={{ color: 'var(--color-primary)' }}
              >
                {isRegisterMode ? '去登录' : '注册一个'}
              </button>
            </p>
          </div>
        </div>
      </div>

      {mergePromptCount !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="card-base !p-6 w-full max-w-sm" style={{ boxShadow: 'var(--shadow-card-hover)' }}>
            <h3 className="text-h5 mb-2" style={{ color: 'var(--color-ink)' }}>
              发现未登录期间的练习记录
            </h3>
            <p className="text-body-sm mb-5" style={{ color: 'var(--color-steel)' }}>
              本机检测到 {mergePromptCount} 条未登录期间产生的练习/错题记录，
              是否并入当前账号？并入后会自动同步到服务器。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMergePromptCount(null)}
                className="rounded-lg px-4 py-2 text-sm"
                style={{ color: 'var(--color-steel)' }}
              >
                不合并
              </button>
              <button
                type="button"
                onClick={handleMerge}
                className="btn-primary rounded-lg px-4 py-2 text-sm !justify-center"
              >
                并入当前账号
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
