import { useState } from 'react'
import { Clock, ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import { loadGenHistory, deleteHistoryEntry, type HistoryEntry } from './genHistoryUtils'

const MODE_LABELS: Record<string, string> = {
  knowledge: '按知识点',
  random: '随机出题',
  'error-gene': '错题基因',
}
const SUBJECT_SHORT: Record<string, string> = {
  'wangdao-structures': '数据结构',
  'wangdao-organization': '组成原理',
  'wangdao-network': '计算机网络',
  'wangdao-os': '操作系统',
}
const DIFF_LABELS: Record<string, string> = {
  easy: '简单',
  medium: '中等',
  hard: '困难',
}

function formatTime(ts: number): string {
  const now = Date.now()
  const diff = now - ts
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  return new Date(ts).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}

interface Props {
  onRestore: (entry: HistoryEntry) => void
}

export default function GenHistory({ onRestore }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [entries, setEntries] = useState(() => loadGenHistory())

  const visible = expanded ? entries : entries.slice(0, 3)

  if (entries.length === 0) return null

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-sm font-medium text-ink-secondary flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" /> 最近生成
        </label>
        {entries.length > 3 && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-xs text-primary-500 hover:text-primary-600 flex items-center gap-0.5 transition-colors"
          >
            {expanded ? '收起' : `展开全部 (${entries.length})`}
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        {visible.map((entry, idx) => (
          <div
            key={entry.timestamp + idx}
            className="group flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-100 dark:border-gray-800 hover:border-primary-200 dark:hover:border-primary-800 hover:bg-primary-50/50 dark:hover:bg-primary-900/10 transition-all cursor-pointer"
            onClick={() => onRestore(entry)}
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="font-medium text-ink">{MODE_LABELS[entry.mode] || entry.mode}</span>
                {entry.subject && (
                  <>
                    <span className="text-ink-muted">·</span>
                    <span className="text-ink-secondary">{SUBJECT_SHORT[entry.subject] || entry.subject}</span>
                  </>
                )}
                {entry.knowledgePoint && (
                  <>
                    <span className="text-ink-muted">·</span>
                    <span className="text-ink-secondary truncate">{entry.knowledgePoint}</span>
                  </>
                )}
              </div>
              <div className="text-xs text-ink-muted mt-0.5">
                {DIFF_LABELS[entry.difficulty]} · {entry.count}题 · {formatTime(entry.timestamp)}
              </div>
            </div>
            <button
              onClick={e => {
                e.stopPropagation()
                deleteHistoryEntry(idx)
                setEntries(loadGenHistory())
              }}
              className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-500 transition-all"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
