import { Monitor, Cpu, Globe, Server, X } from 'lucide-react'
import { cn } from '@/utils/cn'

interface SubjectOption {
  id: string
  short: string
  icon: typeof Monitor
}

const SUBJECTS: SubjectOption[] = [
  { id: 'wangdao-structures', short: '数据结构', icon: Monitor },
  { id: 'wangdao-organization', short: '组成原理', icon: Cpu },
  { id: 'wangdao-network', short: '计算机网络', icon: Globe },
  { id: 'wangdao-os', short: '操作系统', icon: Server },
]

interface Props {
  value: string
  onChange: (v: string) => void
}

export default function SubjectPicker({ value, onChange }: Props) {
  return (
    <div>
      <label className="block text-sm font-medium text-ink-secondary mb-2">
        科目
        {value && (
          <button
            onClick={() => onChange('')}
            className="ml-2 text-xs text-ink-muted hover:text-ink transition-colors"
          >
            <X className="w-3 h-3 inline -mt-0.5" /> 清除
          </button>
        )}
      </label>
      <div className="grid grid-cols-2 gap-2">
        {SUBJECTS.map(s => {
          const active = value === s.id
          return (
            <button
              key={s.id}
              onClick={() => onChange(active ? '' : s.id)}
              className={cn(
                'flex items-center gap-2 px-3 py-2.5 rounded-lg border-2 transition-all duration-150 text-sm cursor-pointer',
                active
                  ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 shadow-sm'
                  : 'border-gray-200 dark:border-gray-700 text-ink hover:border-gray-300 dark:hover:border-gray-600'
              )}
            >
              <s.icon className={cn('w-4 h-4 flex-shrink-0', active ? 'text-primary-500' : 'text-gray-400')} />
              <span className="font-medium truncate">{s.short}</span>
              {active && (
                <svg className="w-4 h-4 ml-auto text-primary-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
