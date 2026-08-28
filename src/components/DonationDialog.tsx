import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface DonationDialogProps {
  open: boolean;
  onClose: () => void;
}

const CHANNELS = [
  { key: 'wechat' as const, label: '微信', image: '/donate/wechat.jpg', alt: '微信收款码' },
  { key: 'alipay' as const, label: '支付宝', image: '/donate/alipay.jpg', alt: '支付宝收款码' },
];

export function DonationDialog({ open, onClose }: DonationDialogProps) {
  const [channel, setChannel] = useState<'wechat' | 'alipay'>('wechat');
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!open) {
      setImgFailed(false);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const activeChannel = CHANNELS.find(c => c.key === channel)
    ?? { key: 'wechat', label: '微信', image: '/donate/wechat.jpg', alt: '微信收款码' };

  const handleSwitch = (key: 'wechat' | 'alipay') => {
    setChannel(key);
    setImgFailed(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}
      onClick={onClose}
      role="dialog"
      aria-label="打赏支持"
    >
      <div
        className="card-base w-full max-w-md !p-6 space-y-4 shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-h5" style={{ color: 'var(--color-ink)' }}>
            支持项目
          </h2>
          <button
            onClick={onClose}
            aria-label="关闭"
            className="p-1.5 rounded-md transition-colors"
            style={{ color: 'var(--color-steel)' }}
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-caption-bold text-center" style={{ color: 'var(--color-slate)' }}>
          项目公测期间完全免费，所有功能无门槛使用。如果它帮到了你，欢迎扫码打赏，纯属自愿，感谢支持 ☕
        </p>

        <div className="flex gap-2">
          {CHANNELS.map(c => (
            <button
              key={c.key}
              type="button"
              onClick={() => handleSwitch(c.key)}
              className="flex-1 py-2 px-3 rounded-md text-caption-bold transition-all"
              style={{
                backgroundColor: channel === c.key ? 'var(--color-primary)' : 'var(--color-surface)',
                color: channel === c.key ? 'var(--color-on-dark)' : 'var(--color-steel)',
              }}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex justify-center">
          {imgFailed ? (
            <p className="text-caption" style={{ color: 'var(--color-steel)' }}>
              收款码加载失败，请稍后再试
            </p>
          ) : (
            <img
              src={activeChannel.image}
              alt={activeChannel.alt}
              onError={() => setImgFailed(true)}
              className="max-w-full"
              style={{ maxHeight: '60vh' }}
            />
          )}
        </div>
      </div>
    </div>
  );
}