import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

interface NavGroupProps {
  label: string;
  children: ReactNode;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

export function NavGroup({ label, children, collapsible = false, defaultCollapsed = false }: NavGroupProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  return (
    <div className="mt-4 mb-1 first:mt-0">
      <span
        className={`block text-micro px-3 mb-1 select-none ${collapsible ? 'cursor-pointer flex items-center gap-1 hover:opacity-80' : ''}`}
        style={{ color: 'var(--color-stone)' }}
        onClick={collapsible ? () => setCollapsed(c => !c) : undefined}
      >
        {collapsible && (
          <ChevronRight
            size={10}
            className="transition-transform duration-150 flex-shrink-0"
            style={{ transform: collapsed ? 'rotate(0deg)' : 'rotate(90deg)' }}
          />
        )}
        {label}
      </span>
      {!collapsed && <div className="space-y-0.5">{children}</div>}
    </div>
  );
}
