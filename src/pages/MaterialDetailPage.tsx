import { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, ExternalLink, FileText, BookOpen, CheckCircle, BookMarked } from 'lucide-react';
import { useMaterialStore } from '../store/useMaterialStore';
import { type MaterialStatus } from '../types';
import { AiSummaryPanel } from '../components/AiSummaryPanel';
import { AiPracticePanel } from '../components/AiPracticePanel';
import { MermaidBlock } from '../components/MermaidBlock';
import { PdfViewerPanel } from '../components/PdfViewerPanel';
import { RagPanel } from '../components/RagPanel';

/**
 * 资料详情页面
 * 功能：
 * 1. 显示资料基本信息（标题、类型、难度、状态）
 * 2. 内容预览（文章 iframe / PDF iframe）
 * 3. AI 总结面板（生成/显示摘要、要点、知识卡片）
 * 4. Mermaid 脑图展示
 */

// 状态选项配置
const STATUS_OPTIONS: { value: MaterialStatus; label: string; icon: typeof BookOpen }[] = [
  { value: 'not-started', label: '未开始', icon: BookOpen },
  { value: 'in-progress', label: '进行中', icon: FileText },
  { value: 'completed', label: '已完成', icon: CheckCircle },
];

// 难度等级中文映射
const DIFFICULTY_LABELS = {
  beginner: '入门',
  intermediate: '进阶',
  advanced: '高级',
} as const;

/**
 * 资料详情页组件
 */
export function MaterialDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  // 从 store 获取资料状态和方法
  const { materials, fetchMaterials, updateMaterial } = useMaterialStore();

  // 页面加载时获取资料列表
  useEffect(() => {
    fetchMaterials();
  }, [fetchMaterials]);

  // 从列表中找到当前资料
  const material = materials.find(m => m.id === id);

  // 资料不存在时显示提示
  if (!material) {
    return (
      <div className="max-w-4xl mx-auto p-8">
        <div className="flex flex-col items-center justify-center py-20">
          <p className="text-gray-500 font-bold">资料不存在</p>
          <button onClick={() => navigate('/materials')} className="mt-4 text-sm text-primary-600 hover:underline">
            返回资料库
          </button>
        </div>
      </div>
    );
  }

  /**
   * 处理状态变更
   * 当用户点击不同状态按钮时，更新资料状态
   */
  const handleStatusChange = (status: MaterialStatus) => {
    updateMaterial(material.id, { status });
  };

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      {/* ========== 顶部导航栏 ========== */}
      <div className="flex items-center justify-between">
        {/* 返回按钮 */}
        <button
          onClick={() => navigate('/materials')}
          className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 transition-colors"
        >
          <ArrowLeft size={16} />
          返回资料库
        </button>

        {/* 如果是知识库导入的资料，显示关联入口 */}
        {material && !material.tags.includes('custom') && material.tags.length > 0 && (
          <button
            onClick={() => navigate('/knowledge')}
            className="flex items-center gap-2 text-sm text-primary-600 hover:text-primary-700 dark:text-primary-400 transition-colors"
          >
            <BookMarked size={16} />
            查看在知识库中
          </button>
        )}

        {/* 状态切换按钮组 */}
        <div className="flex items-center gap-1">
          {STATUS_OPTIONS.map(opt => (
            <button
              key={opt.value}
              onClick={() => handleStatusChange(opt.value)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                material.status === opt.value
                  ? opt.value === 'completed' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                    : opt.value === 'in-progress' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                    : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400'
                  : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              <opt.icon size={12} />
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ========== 标题和元信息 ========== */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">
          {material.title}
        </h1>
        <div className="flex items-center gap-3 text-sm text-gray-400">
          {/* 资料类型 */}
          <span>{material.type === 'pdf' ? 'PDF' : '文章'}</span>
          <span>{DIFFICULTY_LABELS[material.difficulty]}</span>
          {/* 原文链接（仅文章类型有） */}
          {material.url && (
            <a
              href={material.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-primary-600 hover:underline"
            >
              原文链接 <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>

      {/* ========== AI 总结面板 ========== */}
      {/* 显示 AI 生成的摘要、要点、知识卡片 */}
      <AiSummaryPanel material={material} />

      {/* ========== 练习题面板 ========== */}
      {/* 基于资料内容生成练习题，帮助巩固知识 */}
      <AiPracticePanel material={material} />

      {/* ========== 内容预览区 ========== */}
      <section className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-800">
          <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
            内容预览
          </h3>
        </div>

        {/* 预览容器：根据资料类型渲染不同内容 */}
        <div className="h-[600px]">
          {material.type === 'article' && material.url ? (
            // 文章类型：使用 iframe 加载原文
            <iframe
              src={material.url}
              className="w-full h-full border-0"
              title={material.title}
              sandbox="allow-same-origin"
            />
          ) : material.type === 'pdf' && material.pdfData ? (
            // PDF 类型：使用 PDF.js 阅读器
            <PdfViewerPanel data={material.pdfData} className="h-full" />
          ) : (
            // 其他情况：显示提示
            <div className="flex items-center justify-center h-full text-gray-400 text-sm">
              {material.type === 'pdf' ? 'PDF 文件预览不可用' : '无内容可预览'}
            </div>
          )}
        </div>
      </section>

      {/* ========== AI 脑图区域 ========== */}
      {/* 显示 AI 生成的 Mermaid 脑图 */}
      <section className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-gray-100 dark:border-gray-800">
        <h3 className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-4">
          AI 脑图
        </h3>
        <MermaidBlock code={material.mermaidCode || ''} />
      </section>

      {/* ========== AI 问答（可折叠） ========== */}
      <RagPanel
        initialContext={material.title ? `根据资料《${material.title}》回答：` : undefined}
        collapsible
        defaultCollapsed
      />
    </div>
  );
}