import { Loader2, CheckCircle, AlertCircle, RotateCcw, Sparkles } from 'lucide-react'
import type { GeneratedQuestion } from '@/services/aiQuestionGenService'

interface Props {
  isGenerating: boolean
  error: string | null
  generated: GeneratedQuestion[]
  config: { mode: string; subject: string; knowledgePoint: string; difficulty: string; count: number }
  onStartPractice: () => void
  onRetry: () => void
}

const MODE_LABELS: Record<string, string> = {
  knowledge: '按知识点',
  random: '随机出题',
  'error-gene': '错题基因',
}

const DIFF_LABELS: Record<string, string> = {
  easy: '简单',
  medium: '中等',
  hard: '困难',
}

const SUBJECT_LABELS: Record<string, string> = {
  'wangdao-structures': '数据结构',
  'wangdao-organization': '组成原理',
  'wangdao-network': '计算机网络',
  'wangdao-os': '操作系统',
}

export default function GenerationStatus({ isGenerating, error, generated, config, onStartPractice, onRetry }: Props) {
  if (!isGenerating && !error && generated.length === 0) return null

  return (
    <div className="mb-6">
      {/* 生成中 */}
      {isGenerating && (
        <div className="rounded-xl border border-primary-200 dark:border-primary-800 bg-gradient-to-r from-primary-50 to-blue-50 dark:from-primary-900/20 dark:to-blue-900/20 p-5">
          <div className="flex items-center gap-3 mb-3">
            <Loader2 className="w-5 h-5 text-primary-500 animate-spin" />
            <span className="text-sm font-semibold text-primary-700 dark:text-primary-300">AI 正在生成题目...</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Tag label={MODE_LABELS[config.mode] || config.mode} />
            {config.subject && <Tag label={SUBJECT_LABELS[config.subject] || config.subject} />}
            {config.knowledgePoint && <Tag label={config.knowledgePoint} />}
            <Tag label={DIFF_LABELS[config.difficulty] || config.difficulty} />
            <Tag label={`${config.count} 题`} />
          </div>
        </div>
      )}

      {/* 生成成功 */}
      {!isGenerating && generated.length > 0 && !error && (
        <div className="rounded-xl border border-green-200 dark:border-green-800 bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <CheckCircle className="w-5 h-5 text-green-500" />
              <div>
                <span className="text-sm font-semibold text-green-700 dark:text-green-300">
                  成功生成 {generated.length} 道题目
                </span>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  <Tag label={MODE_LABELS[config.mode] || config.mode} />
                  {config.subject && <Tag label={SUBJECT_LABELS[config.subject] || config.subject} />}
                  {config.knowledgePoint && <Tag label={config.knowledgePoint} />}
                </div>
              </div>
            </div>
            <button
              onClick={onStartPractice}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-green-500 hover:bg-green-600 text-white text-sm font-medium transition-colors shadow-sm"
            >
              <Sparkles className="w-4 h-4" /> 开始答题
            </button>
          </div>
        </div>
      )}

      {/* 生成失败 */}
      {!isGenerating && error && (
        <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-500" />
              <span className="text-sm text-red-700 dark:text-red-300">{error}</span>
            </div>
            <button
              onClick={onRetry}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-600 text-white text-sm font-medium transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> 重试
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Tag({ label }: { label: string }) {
  return (
    <span className="inline-block px-2 py-0.5 rounded-md text-xs font-medium bg-white/60 dark:bg-gray-800/60 text-ink-secondary border border-gray-200/50 dark:border-gray-700/50">
      {label}
    </span>
  )
}
