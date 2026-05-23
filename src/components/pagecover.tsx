interface PageCoverProps {
  pageKey: string;
  title: string;
  subtitle: string;
}

export function PageCover({ title, subtitle }: PageCoverProps) {
  return (
    <div className="space-y-1">
      <h1
        className="text-2xl font-bold tracking-tight"
        style={{ color: 'var(--color-ink)' }}
      >
        {title}
      </h1>
      <p className="text-body-sm" style={{ color: 'var(--color-steel)' }}>
        {subtitle}
      </p>
    </div>
  );
}
