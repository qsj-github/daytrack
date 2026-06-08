import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { Search, X, Clock } from 'lucide-react'
import { KNOWLEDGE_TREES } from '@/data/knowledge'
import type { KnowledgeNode } from '@/types'
import { cn } from '@/utils/cn'

const HISTORY_KEY = 'ai-gen-knowledge-history'
const MAX_HISTORY = 5

function loadHistory(): string[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
  } catch { return [] }
}

function saveHistory(label: string) {
  const list = loadHistory().filter(l => l !== label)
  list.unshift(label)
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)))
}

function flattenNodes(nodes: KnowledgeNode[]): KnowledgeNode[] {
  const result: KnowledgeNode[] = []
  const walk = (list: KnowledgeNode[]) => {
    for (const n of list) {
      result.push(n)
    }
  }
  walk(nodes)
  return result
}

interface Props {
  value: string
  onChange: (v: string) => void
  subject: string
}

export default function KnowledgeInput({ value, onChange, subject }: Props) {
  const [input, setInput] = useState(value)
  const [open, setOpen] = useState(false)
  const [focusIdx, setFocusIdx] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // sync external value
  useEffect(() => { setInput(value) }, [value])

  // flatten knowledge nodes for current subject
  const allNodes = useMemo(() => {
    const trees = subject && KNOWLEDGE_TREES[subject]
      ? KNOWLEDGE_TREES[subject]
      : Object.values(KNOWLEDGE_TREES).flat()
    return flattenNodes(trees)
  }, [subject])

  // filter suggestions
  const suggestions = useMemo(() => {
    if (!input.trim()) return []
    const q = input.trim().toLowerCase()
    return allNodes
      .filter(n => n.label.toLowerCase().includes(q))
      .slice(0, 8)
  }, [input, allNodes])

  // recent history
  const history = useMemo(() => loadHistory(), [])

  // show suggestions when input focused and has text, or show history when empty
  const showDropdown = open && (input.trim() ? suggestions.length > 0 : history.length > 0)
  const displayList = input.trim() ? suggestions.map(s => s.label) : history

  const selectItem = useCallback((label: string) => {
    setInput(label)
    onChange(label)
    saveHistory(label)
    setOpen(false)
    setFocusIdx(-1)
  }, [onChange])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!showDropdown) return
    const len = displayList.length
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setFocusIdx(i => (i + 1) % len)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setFocusIdx(i => (i - 1 + len) % len)
    } else if (e.key === 'Enter' && focusIdx >= 0) {
      e.preventDefault()
      selectItem(displayList[focusIdx])
    } else if (e.key === 'Escape') {
      setOpen(false)
      setFocusIdx(-1)
    }
  }

  const handleClear = () => {
    setInput('')
    onChange('')
    inputRef.current?.focus()
  }

  // click outside to close
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  // scroll focused item into view
  useEffect(() => {
    if (focusIdx >= 0 && listRef.current) {
      const items = listRef.current.children
      items[focusIdx]?.scrollIntoView({ block: 'nearest' })
    }
  }, [focusIdx])

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-sm font-medium text-ink-secondary mb-2">知识点</label>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
        <input
          ref={inputRef}
          value={input}
          onChange={e => {
            setInput(e.target.value)
            setOpen(true)
            setFocusIdx(-1)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="输入知识点名称，如：二叉树、快排、虚存..."
          className="w-full pl-9 pr-8 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm text-ink placeholder-ink-muted focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-shadow"
        />
        {input && (
          <button
            onClick={handleClear}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-ink transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* dropdown */}
      {showDropdown && (
        <div
          ref={listRef}
          className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-xl"
        >
          {!input.trim() && history.length > 0 && (
            <div className="px-3 py-1.5 text-xs text-ink-muted flex items-center gap-1 border-b border-gray-100 dark:border-gray-700">
              <Clock className="w-3 h-3" /> 最近使用
            </div>
          )}
          {displayList.map((label, idx) => {
            const node = allNodes.find(n => n.label === label)
            return (
              <button
                key={label + idx}
                onClick={() => selectItem(label)}
                onMouseEnter={() => setFocusIdx(idx)}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 text-sm text-left transition-colors cursor-pointer',
                  focusIdx === idx
                    ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300'
                    : 'text-ink hover:bg-gray-50 dark:hover:bg-gray-700/50'
                )}
              >
                <span className="truncate">{label}</span>
                {node?.chapter && (
                  <span className="ml-2 flex-shrink-0 text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-ink-muted truncate max-w-[120px]">
                    {node.chapter}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
