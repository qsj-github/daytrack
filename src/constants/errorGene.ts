import type { ErrorGeneCategory, RepairPhase } from '@/types';

/** 错误基因的 UI 展示配置 */
export const ERROR_GENE_META: Record<ErrorGeneCategory, {
  label: string;
  icon: string;
  color: string;
  bgColor: string;
  shortSuggestion: string;
}> = {
  'concept-forgotten': {
    label: '概念遗忘',
    icon: '🧠',
    color: 'text-red-600',
    bgColor: 'bg-red-50 dark:bg-red-900/20',
    shortSuggestion: '回归教材，重点复习定义和定理',
  },
  'concept-misunderstood': {
    label: '概念误解',
    icon: '🤔',
    color: 'text-orange-600',
    bgColor: 'bg-orange-50 dark:bg-orange-900/20',
    shortSuggestion: '对比正反例，纠正理解偏差',
  },
  'application-failure': {
    label: '应用困难',
    icon: '🔧',
    color: 'text-yellow-600',
    bgColor: 'bg-yellow-50 dark:bg-yellow-900/20',
    shortSuggestion: '多做同类题，掌握解题套路',
  },
  'confusion': {
    label: '知识混淆',
    icon: '🔄',
    color: 'text-purple-600',
    bgColor: 'bg-purple-50 dark:bg-purple-900/20',
    shortSuggestion: '画对比表格，理清区别联系',
  },
  'misreading': {
    label: '审题不清',
    icon: '👁️',
    color: 'text-sky-600',
    bgColor: 'bg-sky-50 dark:bg-sky-900/20',
    shortSuggestion: '养成圈画关键词的读题习惯',
  },
  'careless': {
    label: '粗心大意',
    icon: '😅',
    color: 'text-teal-600',
    bgColor: 'bg-teal-50 dark:bg-teal-900/20',
    shortSuggestion: '放慢节奏，答完检查一遍',
  },
  'calculation': {
    label: '计算失误',
    icon: '🔢',
    color: 'text-rose-600',
    bgColor: 'bg-rose-50 dark:bg-rose-900/20',
    shortSuggestion: '强化心算+草稿纸规范训练',
  },
  'method': {
    label: '方法不当',
    icon: '📐',
    color: 'text-indigo-600',
    bgColor: 'bg-indigo-50 dark:bg-indigo-900/20',
    shortSuggestion: '总结各类题型的标准解法',
  },
  'time-pressure': {
    label: '时间压力',
    icon: '⏰',
    color: 'text-amber-600',
    bgColor: 'bg-amber-50 dark:bg-amber-900/20',
    shortSuggestion: '限时训练，合理分配答题时间',
  },
  'logic-gap': {
    label: '逻辑跳跃',
    icon: '🧩',
    color: 'text-violet-600',
    bgColor: 'bg-violet-50 dark:bg-violet-900/20',
    shortSuggestion: '分步骤推导，写出完整推理链',
  },
  'knowledge-gap': {
    label: '知识缺口',
    icon: '📚',
    color: 'text-cyan-600',
    bgColor: 'bg-cyan-50 dark:bg-cyan-900/20',
    shortSuggestion: '回溯前置知识点，补齐基础',
  },
  unknown: {
    label: '未明确',
    icon: '❓',
    color: 'text-gray-500',
    bgColor: 'bg-gray-50 dark:bg-gray-900/20',
    shortSuggestion: '结合解析反思错因，必要时求助AI',
  },
};

/** 修复阶段元信息 */
export const REPAIR_PHASE_META: Record<RepairPhase, {
  label: string;
  icon: string;
  color: string;
  order: number;
}> = {
  detected:    { label: '已发现',     icon: '🔍', color: 'text-gray-500',     order: 0 },
  learning:    { label: '学习中',     icon: '📖', color: 'text-blue-500',     order: 1 },
  practicing:  { label: '练习中',     icon: '✏️', color: 'text-yellow-500',   order: 2 },
  reviewing:   { label: '复习中',     icon: '🔄', color: 'text-purple-500',   order: 3 },
  mastered:    { label: '已掌握',     icon: '✅', color: 'text-green-500',    order: 4 },
};
