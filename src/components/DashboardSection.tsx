interface DashboardSectionProps {
  title: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}

export function DashboardSection({ title, icon, action, children }: DashboardSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-h4 flex items-center gap-2" style={{ color: 'var(--color-ink)' }}>
          {icon}
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}
