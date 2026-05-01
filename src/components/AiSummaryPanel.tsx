import { useEffect, useState } from 'react';
import { Sparkles, Loader2, AlertCircle, RefreshCw, Brain } from 'lucide-react';
import { useSettingsStore } from '../store/useSettingsStore';
import { useMaterialStore } from '../store/useMaterialStore';
import { useXPStore } from '../store/useXPStore';
import { summarizeWithAI } from '../services/ai';
import { extractArticleContent, extractPDFContent } from '../services/contentExtractor';
import { type StudyMaterial } from '../types';

/**
 * AI 总结面板组件
 * 功能：
 * 1. 显示资料的 AI 生成的摘要、要点、知识卡片
 * 2. 一键生成/重新生成总结
 * 3. 关联 XP 奖励
 */
export function AiSummaryPanel({ material }: { material: StudyMaterial }) {
  const { settings, fetchSettings } = useSettingsStore();
  const { updateMaterial } = useMaterialStore();
  const { addXP, fetchProfile } = useXPStore();

  // 组件状态
  const [isGenerating, setIsGenerating] = useState(false);       // 是否正在生成
  const [error, setError] = useState<string | null>(null);     // 错误信息
  const [parsedSummary, setParsedSummary] = useState<string | null>(null);   // 解析后的摘要
  const [parsedPoints, setParsedPoints] = useState<string[]>([]);           // 解析后的要点
  const [parsedCards, setParsedCards] = useState<{ concept: string; explanation: string; example?: string }[]>([]); // 知识卡片

  // 组件挂载时加载设置
  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  /**
   * 生成 AI 总结
   * 流程：提取内容 -> 调用 AI -> 解析结果 -> 更新资料 -> 发放 XP
   */
  const handleGenerate = async () => {
    if (!settings?.aiApiKey) {
      setError('请先在设置页面配置 AI API Key');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      // 从资料中提取真实内容
      let content = '';
      if (material.type === 'article' && material.url) {
        content = await extractArticleContent(material.url, settings.corsProxyUrl || undefined);
      } else if (material.type === 'pdf' && material.pdfData) {
        let pdfBytes: BlobPart;
        try {
          pdfBytes = material.pdfData.slice(0);
        } catch {
          setError('PDF 数据已损坏，请在资料库中重新上传');
          setIsGenerating(false);
          return;
        }
        const file = new File([pdfBytes], `${material.title}.pdf`, { type: 'application/pdf' });
        content = await extractPDFContent(file);
      }

      if (!content || content.trim().length === 0) {
        setError('无法从资料中提取内容，请确认资料可访问');
        return;
      }

      // 调用 AI 服务生成总结
      const result = await summarizeWithAI(content, settings, material.title);

      // 解析结果
      setParsedSummary(result.summary);
      setParsedPoints(result.keyPoints);
      setParsedCards(result.knowledgeCards);

      // 更新资料记录摘要和脑图
      await updateMaterial(material.id, {
        summary: result.summary,
        mermaidCode: result.mermaidCode,
        status: material.status === 'not-started' ? 'in-progress' : material.status,
      });

      // 发放 XP 奖励
      await addXP('ai-summary', 50, `总结 ${material.title}`);
      await fetchProfile();

    } catch (err) {
      console.error('生成总结失败:', err);
      setError(err instanceof Error ? err.message : '生成总结失败，请重试');
    } finally {
      setIsGenerating(false);
    }
  };

  // 显示已有的摘要或生成按钮
  const hasSummary = material.summary || parsedSummary;

  return (
    <section className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-100 dark:border-gray-800 space-y-4">
      {/* 标题栏 */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest flex items-center gap-2">
          <Sparkles size={14} className="text-primary-500" />
          AI 总结
        </h3>

        {/* 重新生成按钮（已有总结时显示） */}
        {hasSummary && !isGenerating && (
          <button
            onClick={handleGenerate}
            className="flex items-center gap-1 text-xs text-gray-400 hover:text-primary-600 transition-colors"
            title="重新生成"
          >
            <RefreshCw size={12} />
            重新生成
          </button>
        )}
      </div>

      {/* 加载状态 */}
      {isGenerating && (
        <div className="flex items-center justify-center py-8">
          <div className="flex items-center gap-3 text-gray-500">
            <Loader2 size={20} className="animate-spin" />
            <span className="text-sm">正在生成 AI 总结...</span>
          </div>
        </div>
      )}

      {/* 错误提示 */}
      {error && (
        <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-900/20 rounded-xl text-red-600 dark:text-red-400">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {/* 总结内容 */}
      {!isGenerating && hasSummary && (
        <div className="space-y-4">
          {/* 摘要 */}
          {(parsedSummary || material.summary) && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">摘要</h4>
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                {parsedSummary || material.summary}
              </p>
            </div>
          )}

          {/* 要点列表 */}
          {parsedPoints.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">关键要点</h4>
              <ul className="space-y-1.5">
                {parsedPoints.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary-500 mt-2 flex-shrink-0" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 知识卡片 */}
          {parsedCards.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 flex items-center gap-1.5">
                <Brain size={12} />
                知识卡片
              </h4>
              <div className="grid gap-2">
                {parsedCards.map((card, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700"
                  >
                    <p className="text-sm font-bold text-primary-600 dark:text-primary-400 mb-1">
                      {card.concept}
                    </p>
                    <p className="text-xs text-gray-600 dark:text-gray-400">
                      {card.explanation}
                    </p>
                    {card.example && (
                      <p className="text-xs text-gray-400 dark:text-gray-500 mt-1 italic">
                        例：{card.example}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 无总结时显示生成按钮 */}
      {!isGenerating && !hasSummary && !error && (
        <div className="text-center py-6">
          <p className="text-sm text-gray-400 mb-4">
            点击下方按钮，让 AI 为你总结这篇资料
          </p>
          <button
            onClick={handleGenerate}
            disabled={!settings?.aiApiKey}
            className="inline-flex items-center gap-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-all hover:scale-105 disabled:scale-100"
          >
            <Sparkles size={16} />
            {settings?.aiApiKey ? '生成 AI 总结' : '请先配置 AI Key'}
          </button>
        </div>
      )}

      {/* XP 奖励提示 */}
      {hasSummary && !isGenerating && (
        <div className="text-center pt-2 border-t border-gray-100 dark:border-gray-800">
          <p className="text-xs text-gray-400">
            完成此总结可获得 <span className="text-primary-600 font-bold">+50 XP</span>
          </p>
        </div>
      )}
    </section>
  );
}
