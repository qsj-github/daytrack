import {
  AlertTriangle, BookOpen, Calculator, CircleDashed, Clock,
  Compass, Eye, GitBranch, GitMerge, HelpCircle, Puzzle, Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ERROR_GENE_META } from '@/constants/errorGene';
import type { ErrorGeneCategory } from '@/types';

// 历史数据中落库的中文错因类别（ERROR_GENE_META 之外的兜底,由原 DashboardOverviewView 迁移而来）
const LEGACY_GENE_LABEL: Record<string, string> = {
  '概念混淆': '概念混淆',
  '记忆偏差': '概念遗忘',
  '粗心': '粗心大意',
  '逻辑断链': '逻辑跳跃',
  '操作失误': '方法不当',
  '知识盲区': '应用困难',
  '题目理解': '审题不清',
  '表达不规范': '表达不规范',
};

/** 错因 category（英文 key 或历史中文值）→ 展示用中文名 */
export function geneLabel(category: string): string {
  return ERROR_GENE_META[category as ErrorGeneCategory]?.label
    ?? LEGACY_GENE_LABEL[category]
    ?? category;
}

// 历史中文值 → 标准英文 key（反查用）
const LEGACY_TO_KEY: Record<string, ErrorGeneCategory> = {
  '概念遗忘': 'concept-forgotten',
  '粗心大意': 'careless',
  '逻辑跳跃': 'logic-gap',
  '方法不当': 'method',
  '应用困难': 'application-failure',
  '审题不清': 'misreading',
  '概念混淆': 'confusion',
};

/** 错因 category → 归一化后的标准英文 key（用于图标查表） */
function normalizeCategory(category: string): ErrorGeneCategory {
  if (category in ERROR_GENE_META) return category as ErrorGeneCategory;
  // 历史中文值反查英文 key
  return LEGACY_TO_KEY[category] ?? 'unknown';
}

const ICONS: Record<ErrorGeneCategory, LucideIcon> = {
  'concept-forgotten': BookOpen,
  'concept-misunderstood': HelpCircle,
  'application-failure': Wrench,
  'confusion': GitMerge,
  'misreading': Eye,
  'careless': AlertTriangle,
  'calculation': Calculator,
  'method': Compass,
  'time-pressure': Clock,
  'logic-gap': GitBranch,
  'knowledge-gap': Puzzle,
  'unknown': CircleDashed,
};

/** 错因 category（英文或中文）→ lucide 图标组件 */
export function errorGeneIcon(category: string): LucideIcon {
  return ICONS[normalizeCategory(category)];
}