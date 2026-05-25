/**
 * 笔记整理模块
 *
 * 功能：
 * 1. 将用户原始笔记（文本）结构化为 Markdown 格式
 * 2. 提取知识点并自动打标签
 * 3. 关联已有知识库内容
 * 4. 生成思维导图（Mermaid 语法）
 *
 * 使用方式：在文档页面或独立工具页中使用
 */

import { useState } from 'react';
import { FileText, Loader2, Copy, Check, BookOpen, Network, AlertCircle } from 'lucide-react';
import { useSettingsStore } from '../store/useSettingsStore';
import { callAI } from '../services/ai';

interface OrganizedNote {
  title: string;
  markdown: string;
  tags: string[];
  keyConcepts: { name: string; description: string }[];
  mermaidCode: string;
}

interface NoteOrganizerProps {
  initialContent?: string;
  onInsert?: (markdown: string) => void;
}

export function NoteOrganizer({ initialContent = '', onInsert }: NoteOrganizerProps) {
  const { settings } = useSettingsStore();
  const [rawNote, setRawNote] = useState(initialContent);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OrganizedNote | null>(null);
  const [copied, setCopied] = useState(false);

  const handleOrganize = async () => {
    if (!rawNote.trim()) return;
    if (!settings?.aiApiKey) {
      setError('请先在设置中配置 AI API Key');
      return;
    }
    setIsLoading(true);
    setError(null);

    const prompt = `你是一位学习笔记整理专家。请将以下原始笔记整理为结构化格式。

## 原始笔记
${rawNote}

## 要求
1. 生成一个简洁准确的标题
2. 使用 Markdown 格式组织内容（标题、列表、加粗、代码块等）
3. 提取核心知识点（概念名 + 一句话描述）
4. 生成标签（3-5 个关键词）
5. 如果内容涉及流程或关系，生成 Mermaid 图表代码

请返回严格的 JSON 格式（不要包含 \`\`\`json 标记）：
{
  "title": "笔记标题",
  "markdown": "整理后的完整 Markdown 内容",
  "tags": ["标签1", "标签2"],
  "keyConcepts": [
    { "name": "概念名", "description": "一句话描述" }
  ],
  "mermaidCode": "graph LR\\n  A[概念1] --> B[概念2]"
}`;

    try {
      const response = await callAI(settings, prompt, 4096);
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as OrganizedNote;
        setResult({
          title: parsed.title || '整理后的笔记',
          markdown: parsed.markdown || response,
          tags: parsed.tags || [],
          keyConcepts: parsed.keyConcepts || [],
          mermaidCode: parsed.mermaidCode || '',
        });
      } else {
        setResult({
          title: '整理后的笔记',
          markdown: response,
          tags: [],
          keyConcepts: [],
          mermaidCode: '',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '整理失败');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!result) return;
    navigator.clipboard.writeText(result.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleInsert = () => {
    if (!result || !onInsert) return;
    onInsert(result.markdown);
  };

  return (
    <div className="space-y-4">
      {/* 输入区 */}
      <div>
        <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 block">
          原始笔记
        </label>
        <textarea
          value={rawNote}
          onChange={(e) => setRawNote(e.target.value)}
          placeholder="在此粘贴或输入您的原始笔记内容...&#10;&#10;支持任意格式：课堂笔记、截图OCR文本、语音转写等"
          className="w-full h-40 p-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
        />
      </div>

      {/* 操作按钮 */}
      <div className="flex items-center gap-3">
        <button
          onClick={handleOrganize}
          disabled={!rawNote.trim() || isLoading}
          className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 disabled:from-gray-300 disabled:to-gray-400 text-white text-sm font-bold rounded-xl transition-all disabled:cursor-not-allowed"
        >
          {isLoading ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
          {isLoading ? '整理中...' : 'AI 整理笔记'}
        </button>
        {result && (
          <>
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-500 hover:text-primary-600 bg-gray-100 dark:bg-gray-800 rounded-xl transition-all"
            >
              {copied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
              {copied ? '已复制' : '复制 Markdown'}
            </button>
            {onInsert && (
              <button
                onClick={handleInsert}
                className="flex items-center gap-1.5 px-3 py-2 text-sm text-white bg-primary-600 hover:bg-primary-700 rounded-xl transition-all"
              >
                插入到文档
              </button>
            )}
          </>
        )}
      </div>

      {/* 错误提示 */}
      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
          <AlertCircle size={16} className="text-red-500 flex-shrink-0" />
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        </div>
      )}

      {/* 整理结果 */}
      {result && (
        <div className="space-y-4">
          {/* 标题 + 标签 */}
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">{result.title}</h3>
            {result.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {result.tags.map((tag, i) => (
                  <span key={i} className="px-2 py-0.5 bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 text-xs rounded-full">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Markdown 内容 */}
          <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl">
            <pre className="whitespace-pre-wrap font-mono text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
              {result.markdown}
            </pre>
          </div>

          {/* 核心知识点 */}
          {result.keyConcepts.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 mb-2 flex items-center gap-1">
                <BookOpen size={12} /> 核心知识点
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {result.keyConcepts.map((kc, i) => (
                  <div key={i} className="p-3 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl">
                    <p className="text-sm font-bold text-gray-800 dark:text-gray-200">{kc.name}</p>
                    <p className="text-xs text-gray-500 mt-1">{kc.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 思维导图 */}
          {result.mermaidCode && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 mb-2 flex items-center gap-1">
                <Network size={12} /> 知识图谱
              </h4>
              <div className="p-3 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl">
                <pre className="text-xs text-gray-500 font-mono overflow-x-auto">
                  {result.mermaidCode}
                </pre>
                <p className="text-[10px] text-gray-400 mt-2">
                  复制以上代码到 Mermaid 渲染器（如 mermaid.live）查看图表
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
