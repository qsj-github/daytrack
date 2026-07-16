import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { validatePassword } from '@/services/api';

export function LoginPage() {
  const { login, register, seedAdmin, isAuthenticated, isLoading } = useAuthStore();
  const navigate = useNavigate();

  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    seedAdmin();
  }, [seedAdmin]);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, navigate]);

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

          {!isRegisterMode && import.meta.env.DEV && (
            <div className="mt-4 p-3 rounded-md" style={{ backgroundColor: 'var(--card-tint-lavender)', border: '1px solid var(--color-hairline)' }}>
              <p className="text-caption text-center" style={{ color: 'var(--color-charcoal)' }}>
                测试账号：<span className="font-semibold">admin</span> / <span className="font-semibold">admin123</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
