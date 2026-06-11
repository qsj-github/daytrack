import { useState } from 'react'
import { RefreshCw, BarChart3, Sparkles, Zap } from 'lucide-react'
import { PaywallGuard } from '@/components/PaywallGuard'
import { useSettingsStore } from '@/store/useSettingsStore'
import { generateQuestions, toPracticeQuestion, type GeneratedQuestion } from '@/services/aiQuestionGenService'
import { getLimitInfo } from '@/services/usageLimitService'
import type { PracticeQuestion, AiExplanation } from '@/types'
import { PracticeCard } from '@/components/PracticeCard'
import ModeSelector from '@/components/ai-gen/ModeSelector'
import SubjectPicker from '@/components/ai-gen/SubjectPicker'
import KnowledgeInput from '@/components/ai-gen/KnowledgeInput'
import ConfigPanel from '@/components/ai-gen/ConfigPanel'
import GenerationStatus from '@/components/ai-gen/GenerationStatus'
import GenHistory from '@/components/ai-gen/GenHistory'
import { saveGenHistory, type HistoryEntry } from '@/components/ai-gen/genHistoryUtils'

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: '简单',
  medium: '中等',
  hard: '困难',
}

export function AiQuestionGenPage() {
  const settings = useSettingsStore(s => s.settings)

  const [mode, setModeState] = useState('knowledge')
  const [selectedSubject, setSelectedSubject] = useState('')
  const [knowledgePoint, setKnowledgePoint] = useState('')
  const [difficulty, setDifficulty] = useState('medium')
  const [count, setCount] = useState(5)
  const [generated, setGenerated] = useState<GeneratedQuestion[]>([])
  const [currentIndex, setCurrentIdx] = useState(0)
  const [isGenerating, setIsGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [userAnswers, setUserAnswers] = useState<Record<number, string | string[]>>({})
  const [showResults, setShowResults] = useState(false)
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({})

  const limitInfo = getLimitInfo('question-gen')
  const remaining = limitInfo.isPaid ? Infinity : Math.max(0, limitInfo.limit - limitInfo.used)
  const canGenerate = !!settings?.aiApiKey && (mode !== 'knowledge' || knowledgePoint.trim()) && remaining > 0

  const handleGenerate = async () => {
    if (!settings?.aiApiKey) return
    setIsGenerating(true)
    setGenError(null)
    setGenerated([])
    setShowResults(false)
    setUserAnswers({})
    setSavedIds(new Set())
    setCurrentIdx(0)
    setAiExplanations({})

    try {
      const result = await generateQuestions(
        {
          subject: selectedSubject || '408统考',
          difficulty: difficulty as 'easy' | 'medium' | 'hard',
          type: 'choice',
          count,
          ...(mode === 'knowledge' && { focusPoints: [knowledgePoint] }),
          ...(mode === 'error-gene' && { focusPoints: ['基于错题基因的变式题'] }),
        },
        settings,
      )
      if (result.length === 0) {
        setGenError('AI 未能生成题目，请调整知识点或重试')
      } else {
        setGenerated(result)
        saveGenHistory({ mode, subject: selectedSubject, knowledgePoint, difficulty, count })
      }
    } catch (e) {
      setGenError(e instanceof Error ? e.message : '生成失败，请检查网络或 API 配置')
    } finally {
      setIsGenerating(false)
    }
  }

  const handleAnswer = (_qid: string, answer: string | string[]) => {
    const normalized = Array.isArray(answer) ? answer.join(',') : answer
    setUserAnswers(prev => ({ ...prev, [currentIndex]: normalized }))
  }

  const handleNext = () => {
    if (currentIndex < generated.length - 1) setCurrentIdx(i => i + 1)
    else setShowResults(true)
  }

  const handlePrev = () => setCurrentIdx(i => Math.max(0, i - 1))

  const currentQuestion: PracticeQuestion | undefined = generated[currentIndex]
    ? toPracticeQuestion(generated[currentIndex], selectedSubject || '408', knowledgePoint || '综合')
    : undefined

  const handleRequestExplanation = async (q: PracticeQuestion) => {
    if (aiExplanations[q.id]) return
    try {
      const { generateExplanation } = await import('@/services/aiExplanationService')
      if (!settings) return
      const exp = await generateExplanation(q, settings)
      setAiExplanations(prev => ({ ...prev, [q.id]: exp.explanation }))
    } catch { /* silent */ }
  }

  const handleSaveToBank = (q: GeneratedQuestion) => {
    const STORAGE_KEY = 'ai-gen-saved-questions'
    try {
      const saved: GeneratedQuestion[] = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
      if (saved.some(s => s.question === q.question)) {
        setSavedIds(prev => new Set(prev).add(q.question))
        return
      }
      saved.unshift(q)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved.slice(0, 100)))
      setSavedIds(prev => new Set(prev).add(q.question))
    } catch { /* ignore */ }
  }

  const handleRestoreHistory = (entry: HistoryEntry) => {
    setModeState(entry.mode)
    setSelectedSubject(entry.subject)
    setKnowledgePoint(entry.knowledgePoint)
    setDifficulty(entry.difficulty)
    setCount(entry.count)
  }

  return (
    <PaywallGuard feature="AI 出题">
    <div className="min-h-screen bg-page">
      {/* Header */}
      <div className="mb-6 animate-fade-in">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2 rounded-lg bg-gradient-to-br from-purple-500 to-pink-500 text-white shadow-lg shadow-purple-500/25">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-ink">AI 出题</h1>
            <p className="text-sm text-ink-muted">
              {generated.length > 0
                ? `${generated.length} 道题目 · ${DIFFICULTY_LABELS[difficulty]}`
                : '智能生成 408 考研题目'}
            </p>
            {!limitInfo.isPaid && (
              <p className="text-xs text-ink-muted mt-0.5 flex items-center gap-1">
                <Zap size={11} className="text-amber-500" />
                今日剩余 {remaining}/{limitInfo.limit} 次
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Config + History layout */}
      {generated.length === 0 && !isGenerating && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6 animate-fade-in-up">
          {/* Config Panel - 2/3 */}
          <div className="lg:col-span-2 space-y-5">
            <ModeSelector value={mode} onChange={setModeState} />
            <SubjectPicker value={selectedSubject} onChange={setSelectedSubject} />
            <KnowledgeInput
              value={knowledgePoint}
              onChange={setKnowledgePoint}
              subject={selectedSubject}
            />
            <ConfigPanel
              difficulty={difficulty}
              onDifficultyChange={setDifficulty}
              count={count}
              onCountChange={setCount}
            />
            <GenerateButton disabled={!canGenerate} loading={isGenerating} onClick={handleGenerate} />
          </div>

          {/* History - 1/3 */}
          <div className="lg:col-span-1">
            <div className="sticky top-6 space-y-4">
              <GenHistory onRestore={handleRestoreHistory} />
            </div>
          </div>
        </div>
      )}

      {/* Generation Status */}
      <GenerationStatus
        isGenerating={isGenerating}
        error={genError}
        generated={generated}
        config={{ mode, subject: selectedSubject, knowledgePoint, difficulty, count }}
        onStartPractice={() => {
          setShowResults(false)
          setCurrentIdx(0)
          setUserAnswers({})
        }}
        onRetry={handleGenerate}
      />

      {/* Practice area */}
      {generated.length > 0 && !showResults && currentQuestion && (
        <div className="animate-fade-in-up">
          <div className="bg-surface rounded-2xl border border-hairline shadow-sm overflow-hidden">
            {/* Progress bar */}
            <div className="px-6 pt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-ink">
                  第 {currentIndex + 1}/{generated.length} 题
                </span>
                <span className="text-xs text-ink-muted">{Object.keys(userAnswers).length} 已作答</span>
              </div>
              <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-primary-500 to-purple-500 rounded-full transition-all duration-300"
                  style={{ width: `${((currentIndex + 1) / generated.length) * 100}%` }}
                />
              </div>
            </div>

            {/* PracticeCard */}
            <div className="px-6 py-5">
              <PracticeCard
                question={currentQuestion}
                onAnswer={handleAnswer}
                isAnswered={currentIndex in userAnswers}
                userAnswer={userAnswers[currentIndex] as string | undefined}
                aiExplanation={aiExplanations[currentQuestion.id] ? {
                  id: currentQuestion.id,
                  questionId: currentQuestion.id,
                  explanation: aiExplanations[currentQuestion.id],
                  knowledgePoint: '',
                  createdAt: Date.now(),
                } as AiExplanation : null}
                onRequestExplanation={() => handleRequestExplanation(currentQuestion)}
              />
            </div>

            {/* Bottom actions */}
            <div className="px-6 pb-5 flex items-center justify-between">
              <button
                onClick={handlePrev}
                disabled={currentIndex === 0}
                className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm text-ink-muted hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-30 transition-colors"
              >
                上一题
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => { setGenerated([]); setGenError(null) }}
                  className="px-4 py-2 rounded-lg text-sm text-ink-muted hover:text-ink hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  重新配置
                </button>
                <button
                  onClick={handleNext}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-primary-500 to-purple-500 hover:from-primary-600 hover:to-purple-600 text-white text-sm font-medium shadow-sm transition-all"
                >
                  {currentIndex === generated.length - 1 ? '查看结果' : '下一题'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Results page */}
      {showResults && generated.length > 0 && (
        <div className="animate-fade-in-up">
          <div className="bg-surface rounded-2xl border border-hairline shadow-sm p-6">
            <div className="flex items-center gap-3 mb-6">
              <BarChart3 className="w-5 h-5 text-purple-500" />
              <h2 className="text-lg font-bold text-ink">答题结果</h2>
            </div>

            {/* Score */}
            <div className="text-center py-6 mb-6 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
              <div className="text-4xl font-bold text-ink mb-1">
                {Object.keys(userAnswers).length}/{generated.length}
              </div>
              <div className="text-sm text-ink-muted">已作答题目</div>
            </div>

            {/* Answer details */}
            <div className="space-y-3 mb-6">
              {generated.map((q, idx) => {
                const userAns = userAnswers[idx]
                const pq = toPracticeQuestion(q, selectedSubject || '408', knowledgePoint || '综合')
                const correctAns = Array.isArray(pq.answer) ? pq.answer : [pq.answer]
                const isCorrect = userAns !== undefined && (
                  Array.isArray(userAns)
                    ? JSON.stringify([...userAns].sort()) === JSON.stringify([...correctAns].sort())
                    : userAns === pq.answer
                )
                return (
                  <div key={idx} className="flex items-start gap-3 p-3 rounded-lg bg-gray-50 dark:bg-gray-800/30">
                    <span className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                      userAns === undefined ? 'bg-gray-200 dark:bg-gray-700 text-ink-muted' :
                      isCorrect ? 'bg-green-100 dark:bg-green-900/30 text-green-600' : 'bg-red-100 dark:bg-red-900/30 text-red-600'
                    }`}>
                      {idx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-ink line-clamp-2">{q.question}</p>
                      <div className="flex items-center gap-3 mt-1.5">
                        <span className="text-xs text-ink-muted">
                          正确答案: <span className="font-medium text-green-600 dark:text-green-400">{correctAns.join(', ')}</span>
                        </span>
                        {userAns !== undefined && !isCorrect && (
                          <span className="text-xs text-ink-muted">
                            你的答案: <span className="font-medium text-red-600 dark:text-red-400">{Array.isArray(userAns) ? userAns.join(', ') : String(userAns)}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => handleSaveToBank(q)}
                      disabled={savedIds.has(q.question)}
                      className="flex-shrink-0 px-2.5 py-1 rounded-md text-xs bg-primary-500 hover:bg-primary-600 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {savedIds.has(q.question) ? '已存' : '入库'}
                    </button>
                  </div>
                )
              })}
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => {
                  setGenerated([])
                  setShowResults(false)
                  setGenError(null)
                }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 text-white font-medium shadow-md transition-all"
              >
                <RefreshCw className="w-4 h-4" /> 再来一组
              </button>
              <button
                onClick={() => { setGenerated([]); setShowResults(false); setGenError(null) }}
                className="px-5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-ink-muted hover:text-ink hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                返回配置
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </PaywallGuard>
  )
}

function GenerateButton({ disabled, loading, onClick }: { disabled: boolean; loading: boolean; onClick: () => void }) {
  return (
    <div className="relative group">
      <button
        onClick={onClick}
        disabled={disabled || loading}
        className="relative w-full py-3 rounded-xl bg-gradient-to-r from-primary-500 to-purple-500 hover:from-primary-600 hover:to-purple-600 text-white font-semibold text-sm shadow-lg shadow-primary-500/25 disabled:opacity-50 disabled:cursor-not-allowed transition-all overflow-hidden"
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" /> 生成中...
          </span>
        ) : (
          <span className="flex items-center justify-center gap-2">
            <Sparkles className="w-4 h-4" /> 生成题目
          </span>
        )}
      </button>
      {!disabled && !loading && (
        <div className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-primary-500 to-purple-500 blur-xl opacity-20 group-hover:opacity-30 transition-opacity" />
      )}
    </div>
  )
}
