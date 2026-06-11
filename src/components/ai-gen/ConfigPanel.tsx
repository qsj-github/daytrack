import { cn } from '@/utils/cn'
import { Minus, Plus } from 'lucide-react'

interface Props {
  difficulty: string
  onDifficultyChange: (v: string) => void
  count: number
  onCountChange: (v: number) => void
}

const DIFFICULTIES = [
  { value: 'easy', label: '简单', color: 'bg-green-500 text-white', ring: 'ring-green-500/30' },
  { value: 'medium', label: '中等', color: 'bg-amber-500 text-white', ring: 'ring-amber-500/30' },
  { value: 'hard', label: '困难', color: 'bg-red-500 text-white', ring: 'ring-red-500/30' },
]

export default function ConfigPanel({ difficulty, onDifficultyChange, count, onCountChange }: Props) {
  return (
    <div className="grid grid-cols-2 gap-4">
      {/* 难度 */}
      <div>
        <label className="block text-sm font-medium text-ink-secondary mb-2">难度</label>
        <div className="flex rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
          {DIFFICULTIES.map(d => {
            const active = difficulty === d.value
            return (
              <button
                key={d.value}
                onClick={() => onDifficultyChange(d.value)}
                className={cn(
                  'flex-1 py-2 text-sm font-medium transition-all duration-150 cursor-pointer',
                  active
                    ? `${d.color} shadow-inner`
                    : 'text-ink-muted hover:bg-gray-50 dark:hover:bg-gray-800'
                )}
              >
                {d.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* 题数 */}
      <div>
        <label className="block text-sm font-medium text-ink-secondary mb-2">题数</label>
        <div className="flex items-center h-[38px] rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
          <button
            onClick={() => onCountChange(Math.max(3, count - 1))}
            disabled={count <= 3}
            className="w-10 h-full flex items-center justify-center text-ink-muted hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Minus className="w-4 h-4" />
          </button>
          <div className="flex-1 text-center text-sm font-semibold text-ink tabular-nums select-none">
            {count} 题
          </div>
          <button
            onClick={() => onCountChange(Math.min(10, count + 1))}
            disabled={count >= 10}
            className="w-10 h-full flex items-center justify-center text-ink-muted hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
