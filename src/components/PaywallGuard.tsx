/**
 * 付费门控组件
 * 包裹付费功能，非付费用户显示升级提示
 */
import { useAuthStore } from '@/store/useAuthStore';
import { Lock } from 'lucide-react';
import { FEATURE_FLAGS } from '@/config/featureFlags';

interface PaywallGuardProps {
  children: React.ReactNode;
  /** 功能名称，用于提示文案（预留，当前公测直接放行） */
  feature?: string;
  /** 是否强制付费（默认 true）。false 时仅显示标记但不拦截 */
  required?: boolean;
}

export function PaywallGuard({ children, required = true }: PaywallGuardProps) {
  const isPaid = useAuthStore((s) => s.isPaid);

  if (!FEATURE_FLAGS.ENABLE_PAYMENT || isPaid) {
    return <>{children}</>;
  }

  if (!required) {
    return (
      <div className="relative">
        {children}
        <div className="absolute top-2 right-2">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <Lock size={9} />
            免费
          </span>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
