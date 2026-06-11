interface DashboardStatsCardProps {
  icon: React.ReactNode;
  label: string;
  value: number;
  color: string;
  bgColor: string;
  onClick?: () => void;
}

export function DashboardStatsCard({ icon, label, value, color, bgColor, onClick }: DashboardStatsCardProps) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      {...(onClick ? { onClick, className: 'card-base flex flex-col gap-3 cursor-pointer transition-all hover:shadow-md text-left' } : { className: 'card-base flex flex-col gap-3' })}
      style={{ padding: '16px 18px' }}
    >
      <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: bgColor, color }}>
        {icon}
      </div>
      <div>
        <p className="text-body-sm-medium mb-0.5" style={{ color: 'var(--color-ink)' }}>{label}</p>
        <p className="text-h3 tabular-nums" style={{ color }}>{value}</p>
      </div>
    </Wrapper>
  );
}
