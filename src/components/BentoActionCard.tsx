interface BentoActionCardProps {
  icon: React.ReactNode;
  title: string;
  value?: number;
  unit?: string;
  valueLabel?: string;
  color: string;
  bgColor: string;
  disabled: boolean;
  onClick: () => void;
}

export function BentoActionCard({
  icon, title, value, unit, valueLabel, color, bgColor, disabled, onClick,
}: BentoActionCardProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="card-base flex flex-col gap-3 cursor-pointer transition-all hover:shadow-md text-left"
      style={{ padding: '16px 18px', opacity: disabled ? 0.5 : 1 }}
    >
      <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: bgColor, color }}>
        {icon}
      </div>
      <div>
        <p className="text-body-sm-medium mb-0.5" style={{ color: 'var(--color-ink)' }}>{title}</p>
        {value !== undefined ? (
          <p className="text-h3 tabular-nums" style={{ color }}>
            {value} <span className="text-caption font-normal" style={{ color: 'var(--color-steel)' }}>{unit}</span>
          </p>
        ) : (
          <p className="text-caption" style={{ color: 'var(--color-steel)' }}>{valueLabel}</p>
        )}
      </div>
    </button>
  );
}
