import { BookOpen, Shuffle, GitBranch, CheckCircle } from 'lucide-react'
import { cn } from '@/utils/cn'

interface ModeOption {
  value: string
  label: string
  desc: string
  icon: typeof BookOpen
}

const MODES: ModeOption[] = [
  { value: 'knowledge', label: '按知识点', desc: '指定知识点精准出题', icon: BookOpen },
  { value: 'random', label: '随机出题', desc: '随机抽取薄弱知识点', icon: Shuffle },
  { value: 'error-gene', label: '错题基因', desc: '基于错题基因生成变式题', icon: GitBranch },
]

interface Props {
  value: string
  onChange: (v: string) => void
}

export default function ModeSelector({ value, onChange }: Props) {
  return (
    <div>
      <label className="block text-sm font-medium text-ink-secondary mb-2">出题模式</label>
      <div className="grid grid-cols-3 gap-3">
        {MODES.map(m => {
          const active = value === m.value
          return (
            <button
              key={m.value}
              onClick={() => onChange(m.value)}
              className={cn(
                'relative flex flex-col items-center text-center p-4 rounded-xl border-2 transition-all duration-200 cursor-pointer',
                active
                  ? 'border-primary-500 bg-gradient-to-br from-primary-50 to-white shadow-lg shadow-primary-500/10 dark:from-primary-900/30 dark:to-surface dark:shadow-primary-500/5'
                  : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 opacity-75 hover:opacity-100'
              )}
            >
              {active && (
                <CheckCircle className="absolute top-2 right-2 w-5 h-5 text-primary-500 fill-white dark:fill-surface" />
              )}
              <m.icon className={cn('w-6 h-6 mb-2', active ? 'text-primary-500' : 'text-gray-400')} />
              <span className={cn('text-sm font-semibold', active ? 'text-primary-700 dark:text-primary-300' : 'text-ink')}>
                {m.label}
              </span>
              <span className="text-xs text-ink-muted mt-1 leading-tight">{m.desc}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
