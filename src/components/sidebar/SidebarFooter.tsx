import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useThemeStore } from '@/store/useThemeStore';
import { PixelIcon } from '@/components/icons/PixelIcon';
import { BugFeedbackModal } from '@/components/BugFeedbackModal';

export function SidebarFooter() {
  const { isDark, toggle: toggleTheme } = useThemeStore();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <>
      <div
        className="flex-shrink-0 px-3 py-3"
        style={{ borderTop: '1px solid var(--color-hairline)' }}
      >
        <NavLink to="/settings">
          <div
            className="flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer hover:bg-[var(--color-surface)]"
            style={{ color: 'var(--color-charcoal)' }}
          >
            <PixelIcon.Settings size={16} className="flex-shrink-0" />
            <span className="text-body-sm flex-1">设置</span>
          </div>
        </NavLink>

        <div
          onClick={toggleTheme}
          className="flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer hover:bg-[var(--color-surface)]"
          style={{ color: 'var(--color-charcoal)' }}
        >
          {isDark ? (
            <PixelIcon.Sun size={16} className="flex-shrink-0" />
          ) : (
            <PixelIcon.Moon size={16} className="flex-shrink-0" />
          )}
          <span className="text-body-sm flex-1">{isDark ? '浅色模式' : '深色模式'}</span>
        </div>

        <div
          onClick={() => setFeedbackOpen(true)}
          className="flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer hover:bg-[var(--color-surface)]"
          style={{ color: 'var(--color-charcoal)' }}
        >
          <PixelIcon.Bug size={16} className="flex-shrink-0" />
          <span className="text-body-sm flex-1">反馈问题</span>
        </div>
      </div>

      <BugFeedbackModal
        isOpen={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
      />
    </>
  );
}
