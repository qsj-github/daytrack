/**
 * OfflineBanner — 离线状态提示条
 * 在应用顶部显示网络状态
 */
import { WifiOff } from 'lucide-react';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

export function OfflineBanner() {
  const { isOnline } = useNetworkStatus();

  if (isOnline) return null;

  return (
    <div className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center gap-2 py-1.5 px-4 text-xs font-medium text-amber-800 bg-amber-100 dark:text-amber-200 dark:bg-amber-900/80 border-b border-amber-200 dark:border-amber-800">
      <WifiOff className="w-3.5 h-3.5" />
      <span>当前处于离线模式，部分功能可能受限</span>
    </div>
  );
}
