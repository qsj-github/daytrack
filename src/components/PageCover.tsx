import { cn } from '../utils/cn';

const COVERS: Record<string, { image: string; gradient: string }> = {
  practice: {
    image: '/covers/practice.png',
    gradient: 'from-[#5645d4]/20 to-[#7b3ff2]/5',
  },
  'wrong-note': {
    image: '/covers/wrong-note.png',
    gradient: 'from-[#dd5b00]/20 to-[#ff64c8]/5',
  },
  weakness: {
    image: '/covers/weakness.png',
    gradient: 'from-[#1aae39]/20 to-[#2a9d99]/5',
  },
  tasks: {
    image: '/covers/tasks.png',
    gradient: 'from-[#0075de]/20 to-[#5645d4]/5',
  },
  materials: {
    image: '/covers/materials.png',
    gradient: 'from-[#dd5b00]/20 to-[#e5a000]/5',
  },
  stats: {
    image: '/covers/stats.png',
    gradient: 'from-[#2a9d99]/20 to-[#0075de]/5',
  },
  journal: {
    image: '/covers/journal.png',
    gradient: 'from-[#a4a097]/20 to-[#c8c4be]/10',
  },
};

const EMOJIS: Record<string, string> = {
  practice: '🧠',
  'wrong-note': '📝',
  weakness: '🌱',
  tasks: '✅',
  materials: '📚',
  stats: '📊',
  journal: '📔',
};

interface PageCoverProps {
  pageKey: string;
  title: string;
  subtitle?: string;
  emoji?: string;
  className?: string;
}

export function PageCover({ pageKey, title, subtitle, emoji, className }: PageCoverProps) {
  const cover = COVERS[pageKey] || COVERS.practice;
  const icon = emoji || EMOJIS[pageKey] || '📌';

  return (
    <div className={cn('relative overflow-hidden rounded-xl', className)}>
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: `url(${cover.image})` }}
      />
      <div className={`absolute inset-0 bg-gradient-to-r ${cover.gradient}`} />

      <div className="relative z-10 flex items-center gap-4 px-8 py-10">
        <span className="text-4xl leading-none flex-shrink-0">{icon}</span>
        <div>
          <h1 className="text-h2 font-semibold" style={{ color: 'var(--color-ink)' }}>
            {title}
          </h1>
          {subtitle && (
            <p className="text-body-sm mt-1.5" style={{ color: 'var(--color-steel)' }}>
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
