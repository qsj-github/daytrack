/**
 * 付费门控组件
 * 包裹付费功能，非付费用户显示升级提示
 */
import { useAuthStore } from '@/store/useAuthStore';
import { cn } from '@/utils/cn';
import { Lock } from 'lucide-react';

interface PaywallGuardProps {
  children: React.ReactNode;
  /** 功能名称，用于提示文案 */
  feature: string;
  /** 是否强制付费（默认 true）。false 时仅显示标记但不拦截 */
  required?: boolean;
}

export function PaywallGuard({ children, feature, required = true }: PaywallGuardProps) {
  const isPaid = useAuthStore((s) => s.isPaid);

  if (isPaid) {
    return <>{children}</>;
  }

  if (!required) {
    return (
      <div className="relative">
        {children}
        <div className="absolute top-2 right-2">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
            <Lock size={9} />
            PRO
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-xl border p-8 text-center',
        'bg-[var(--color-surface)] border-[var(--color-hairline)]'
      )}
    >
      <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center mx-auto mb-4">
        <Lock size={20} className="text-amber-600 dark:text-amber-400" />
      </div>
      <h3 className="text-lg font-semibold mb-2">{feature} 为付费功能</h3>
      <p className="text-sm text-[var(--color-ink-muted)] mb-4">
        升级到 Pro 版本即可解锁此功能及更多高级特性
      </p>
      <button
        className={cn(
          'rounded-lg px-6 py-2.5 text-sm font-medium transition',
          'bg-sky-500 text-white hover:bg-sky-600'
        )}
        onClick={() => {
          // TODO: 跳转支付页面或弹窗
          window.open('https://example.com/upgrade', '_blank');
        }}
      >
        升级 Pro
      </button>
    </div>
  );
}

