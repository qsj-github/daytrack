import type { ReactNode } from 'react';

interface NavGroupProps {
  label: string;
  children: ReactNode;
}

export function NavGroup({ label, children }: NavGroupProps) {
  return (
    <div className="mt-4 mb-1 first:mt-0">
      <span
        className="block text-micro px-3 mb-1 select-none"
        style={{ color: 'var(--color-stone)' }}
      >
        {label}
      </span>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}
