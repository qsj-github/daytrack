import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
}

export function BottomSheet({ open, onClose, children, title }: BottomSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const startY = useRef(0);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setClosing(false);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const handleClose = () => {
    setClosing(true);
    setTimeout(() => {
      setClosing(false);
      onClose();
    }, 250);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (sheetRef.current && e.touches[0].clientY < sheetRef.current.getBoundingClientRect().top + 40) {
      startY.current = e.touches[0].clientY;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!startY.current) return;
    const dy = e.touches[0].clientY - startY.current;
    if (dy > 0 && sheetRef.current) {
      sheetRef.current.style.transform = `translateY(${dy}px)`;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!startY.current) return;
    const dy = e.changedTouches[0].clientY - startY.current;
    if (dy > 80) handleClose();
    if (sheetRef.current) sheetRef.current.style.transform = '';
    startY.current = 0;
  };

  if (!open && !closing) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end">
      <div
        className={`absolute inset-0 transition-all duration-250 ${closing ? 'bg-black/0' : 'bg-black/40 backdrop-blur-sm'}`}
        onClick={handleClose}
      />
      <div
        ref={sheetRef}
        className={`relative w-full bg-white dark:bg-gray-900 rounded-t-3xl shadow-2xl max-h-[85vh] flex flex-col transition-transform duration-250 ${closing ? 'translate-y-full' : 'animate-slide-up'}`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="flex items-center justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
        </div>
        <div className="flex items-center justify-between px-6 pb-3 flex-shrink-0 border-b border-gray-50 dark:border-gray-800">
          <h3 className="text-base font-bold text-gray-900 dark:text-gray-100">{title || '详情'}</h3>
          <button onClick={handleClose} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-all">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {children}
        </div>
      </div>
      <style>{`
        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
        .animate-slide-up {
          animation: slideUp 0.25s cubic-bezier(0.32, 0.72, 0, 1);
        }
        .duration-250 { transition-duration: 250ms; }
      `}</style>
    </div>
  );
}
