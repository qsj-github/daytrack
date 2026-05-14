/**
 * 错题深度分析模块
 *
 * 功能：
 * 1. 分析错误原因（概念混淆/计算失误/审题不清/知识点缺失）
 * 2. 定位相关知识点，构建知识关联图谱
 * 3. 生成针对性讲解和个性化复习建议
 * 4. 推荐同类练习题
 *
 * 使用方式：在错题本中点击"深度分析"按钮展开
 */

import { useState } from 'react';
import { Brain, Loader2, AlertCircle, BookOpen, Target, Lightbulb, RefreshCw } from 'lucide-react';
import { useSettingsStore } from '../store/useSettingsStore';
import { callAI } from '../services/ai';
import type { PracticeRecord } from '../types';
import { getQuestionById } from '../data/questions';

interface AnalysisResult {
  errorType: string;
  errorTypeLabel: string;
  rootCause: string;
  knowledgePoints: { name: string; importance: string; connection: string }[];
  detailedExplanation: string;
  commonMistakes: string[];
  suggestions: { type: string; content: string }[];
  relatedTopics: string[];
}

interface WrongNoteAnalyzerProps {
  record: PracticeRecord;
  onClose: () => void;
}

const ERROR_TYPE_MAP: Record<string, { label: string; color: string; icon: string }> = {
  concept: { label: '概念混淆', color: 'text-red-600 bg-red-50 dark:bg-red-900/20', icon: '🧠' },
  calculation: { label: '计算失误', color: 'text-orange-600 bg-orange-50 dark:bg-orange-900/20', icon: '🔢' },
  reading: { label: '审题不清', color: 'text-yellow-600 bg-yellow-50 dark:bg-yellow-900/20', icon: '👁️' },
  knowledge_gap: { label: '知识点缺失', color: 'text-purple-600 bg-purple-50 dark:bg-purple-900/20', icon: '📚' },
  careless: { label: '粗心大意', color: 'text-blue-600 bg-blue-50 dark:bg-blue-900/20', icon: '😅' },
};

const SUGGESTION_ICON: Record<string, typeof Brain> = {
  review: BookOpen,
  practice: Target,
  summary: Lightbulb,
};

export function WrongNoteAnalyzer({ record, onClose }: WrongNoteAnalyzerProps) {
  const { settings } = useSettingsStore();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const question = getQuestionById(record.questionId);

  const handleAnalyze = async () => {
    if (!settings?.aiApiKey) {
      setError('请先在设置中配置 AI API Key');
      return;
    }
    setIsLoading(true);
    setError(null);

    const prompt = `你是一位经验丰富的考研辅导老师，请对以下错题进行深度分析。

## 题目信息
- 学科：${record.subject}
- 章节：${record.chapter || '未知'}
- 题目：${question?.question || `题目 ID: ${record.questionId}`}
${question?.options ? `- 选项：${question.options.join(' | ')}` : ''}
- 正确答案：${record.correctAnswer}
- 学生答案：${record.userAnswer}
- 题目解析：${question?.explanation || '无'}
- 做错次数：${record.reviewedCount + 1}

## 分析要求
请返回严格的 JSON 格式（不要包含 \`\`\`json 标记）：
{
  "errorType": "concept|calculation|reading|knowledge_gap|careless",
  "errorTypeLabel": "错误类型中文名",
  "rootCause": "50字以内的根本原因分析",
  "knowledgePoints": [
    { "name": "知识点名称", "importance": "核心|重点|了解", "connection": "与本题的关联说明" }
  ],
  "detailedExplanation": "200字左右的详细分步骤解析，用通俗语言让零基础也能听懂",
  "commonMistakes": ["常见错误1", "常见错误2"],
  "suggestions": [
    { "type": "review|practice|summary", "content": "具体建议内容" }
  ],
  "relatedTopics": ["相关考点1", "相关考点2"]
}`;

    try {
      const response = await callAI(settings, prompt, 2048);
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        setResult(JSON.parse(jsonMatch[0]));
      } else {
        setError('AI 返回格式异常，请重试');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '分析失败');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mt-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl p-4 space-y-4">
      {!result && !isLoading && (
        <div className="text-center py-4">
          <Brain size={32} className="mx-auto mb-2 text-purple-400" />
          <p className="text-sm text-gray-500 mb-3">AI 深度分析错误原因、定位知识点、生成个性化建议</p>
          <button
            onClick={handleAnalyze}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-sm font-bold rounded-xl transition-all"
          >
            开始深度分析
          </button>
        </div>
      )}

      {isLoading && (
        <div className="flex flex-col items-center py-8">
          <Loader2 size={28} className="animate-spin text-purple-500 mb-3" />
          <p className="text-sm text-gray-500">AI 正在深度分析中...</p>
          <p className="text-xs text-gray-400 mt-1">分析错误原因 → 定位知识点 → 生成建议</p>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
          <AlertCircle size={16} className="text-red-500 flex-shrink-0" />
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <button onClick={handleAnalyze} className="ml-auto p-1 text-red-400 hover:text-red-600">
            <RefreshCw size={14} />
          </button>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          {/* 错误类型 + 根因 */}
          <div className="flex items-start gap-3">
            <span className="text-2xl">{ERROR_TYPE_MAP[result.errorType]?.icon || '❓'}</span>
            <div className="flex-1">
              <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${ERROR_TYPE_MAP[result.errorType]?.color || 'text-gray-600 bg-gray-100'}`}>
                {result.errorTypeLabel}
              </span>
              <p className="text-sm text-gray-700 dark:text-gray-300 mt-1">{result.rootCause}</p>
            </div>
          </div>

          {/* 知识点关联 */}
          {result.knowledgePoints.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 mb-2 flex items-center gap-1">
                <BookOpen size={12} /> 关联知识点
              </h4>
              <div className="space-y-2">
                {result.knowledgePoints.map((kp, i) => (
                  <div key={i} className="flex items-start gap-2 p-2 bg-white dark:bg-gray-900 rounded-lg">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      kp.importance === '核心' ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' :
                      kp.importance === '重点' ? 'bg-yellow-100 text-yellow-600 dark:bg-yellow-900/30 dark:text-yellow-400' :
                      'bg-gray-100 text-gray-500 dark:bg-gray-800'
                    }`}>
                      {kp.importance}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-gray-800 dark:text-gray-200">{kp.name}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{kp.connection}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 详细解析 */}
          <div>
            <h4 className="text-xs font-bold text-gray-500 mb-2">📝 详细解析</h4>
            <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap">
              {result.detailedExplanation}
            </p>
          </div>

          {/* 常见错误 */}
          {result.commonMistakes.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 mb-2">⚠️ 常见易错点</h4>
              <ul className="space-y-1">
                {result.commonMistakes.map((m, i) => (
                  <li key={i} className="text-sm text-gray-600 dark:text-gray-400 flex items-start gap-2">
                    <span className="text-orange-500 mt-0.5">•</span>
                    {m}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 复习建议 */}
          {result.suggestions.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 mb-2 flex items-center gap-1">
                <Lightbulb size={12} /> 个性化建议
              </h4>
              <div className="space-y-2">
                {result.suggestions.map((s, i) => {
                  const Icon = SUGGESTION_ICON[s.type] || Lightbulb;
                  return (
                    <div key={i} className="flex items-start gap-2 p-2 bg-white dark:bg-gray-900 rounded-lg">
                      <Icon size={14} className="text-primary-500 mt-0.5 flex-shrink-0" />
                      <p className="text-sm text-gray-700 dark:text-gray-300">{s.content}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 相关考点 */}
          {result.relatedTopics.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <span className="text-xs text-gray-400">相关考点：</span>
              {result.relatedTopics.map((t, i) => (
                <span key={i} className="px-2 py-0.5 bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 text-xs rounded-full">
                  {t}
                </span>
              ))}
            </div>
          )}

          {/* 重新分析 */}
          <div className="text-center pt-2">
            <button
              onClick={handleAnalyze}
              className="text-xs text-gray-400 hover:text-purple-500 transition-colors"
            >
              <RefreshCw size={12} className="inline mr-1" />
              重新分析
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
