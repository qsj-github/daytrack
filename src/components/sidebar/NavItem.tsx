import { NavLink, useLocation } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

interface NavItemProps {
  path: string;
  icon: LucideIcon;
  label: string;
  badge?: number | null;
}

export function NavItem({ path, icon: Icon, label, badge }: NavItemProps) {
  const location = useLocation();
  const isActive = location.pathname === path || (
    path !== '/' && location.pathname.startsWith(`${path}/`)
  );

  return (
    <NavLink to={path}>
      <div
        className="flex items-center gap-3 px-3 py-2 rounded-md transition-all duration-100 cursor-pointer hover:bg-[var(--color-hairline-soft)]"
        style={{
          backgroundColor: isActive ? 'var(--color-surface)' : 'transparent',
          color: isActive ? 'var(--color-ink)' : 'var(--color-charcoal)',
        }}
      >
        <Icon size={16} className="flex-shrink-0" />
        <span className="text-body-sm flex-1">{label}</span>
        {badge != null && badge > 0 && (
          <span
            className="min-w-[18px] h-[18px] rounded-full flex items-center justify-center text-[10px] font-semibold text-white flex-shrink-0"
            style={{ backgroundColor: 'var(--color-error)' }}
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </div>
    </NavLink>
  );
}
