/**
 * 知识点自动映射服务
 * 将题目（真题+教材题）自动映射到知识点叶子节点
 * 用于考频统计、薄弱知识点分析
 */

import { KNOWLEDGE_KEYWORDS, KnowledgeKeywordEntry } from '../data/knowledge/keywordMap';
import type { PracticeQuestion } from '../types';

/** 映射结果 */
export interface QuestionKnowledgeMapping {
  questionId: string;
  subject: string;
  knowledgeNodeIds: string[];
}

/** 从题干+选项+答案中提取纯文本用于匹配 */
function extractMatchText(q: PracticeQuestion): string {
  const parts: string[] = [q.question || ''];
  if (q.options) {
    parts.push(...q.options.filter(Boolean));
  }
  if (q.answer) {
    parts.push(q.answer);
  }
  return parts.join(' ');
}

/** 将 subject 映射到知识树 ID */
function getSubjectTreeId(subject: string): string | null {
  if (subject === '408计算机统考') return null; // 真题需要同时匹配4科
  if (subject === 'wangdao-structures') return 'wangdao-structures';
  if (subject === 'wangdao-organization') return 'wangdao-organization';
  if (subject === 'wangdao-network') return 'wangdao-network';
  if (subject === 'wangdao-os') return 'wangdao-os';
  return null;
}

/**
 * 将单个题目映射到知识点
 * 对于真题(408)，同时匹配所有4科的关键词
 * 对于教材题，只匹配对应科目
 */
export function mapQuestionToKnowledgePoints(q: PracticeQuestion): QuestionKnowledgeMapping {
  const text = extractMatchText(q);
  const treeId = getSubjectTreeId(q.subject);

  // 决定匹配哪些知识点
  const candidates: KnowledgeKeywordEntry[] = treeId
    ? KNOWLEDGE_KEYWORDS.filter(k => k.subject === treeId)
    : KNOWLEDGE_KEYWORDS; // 真题匹配所有科目

  const matched: Array<{ nodeId: string; score: number }> = [];

  for (const entry of candidates) {
    let score = 0;

    // 普通关键词命中
    for (const kw of entry.keywords) {
      if (text.includes(kw)) {
        score += 1;
      }
    }

    // 优先关键词额外加分
    if (entry.priorityKeywords) {
      for (const kw of entry.priorityKeywords) {
        if (text.includes(kw)) {
          score += 2; // 优先关键词权重更高
        }
      }
    }

    if (score > 0) {
      matched.push({ nodeId: entry.nodeId, score });
    }
  }

  // 按分数降序，取前3个知识点（避免过多噪音）
  matched.sort((a, b) => b.score - a.score);
  const topNodeIds = matched.slice(0, 3).map(m => m.nodeId);

  return {
    questionId: q.id,
    subject: q.subject,
    knowledgeNodeIds: topNodeIds,
  };
}

/**
 * 批量映射所有题目
 */
export function batchMapQuestions(questions: PracticeQuestion[]): QuestionKnowledgeMapping[] {
  return questions.map(q => mapQuestionToKnowledgePoints(q));
}

/**
 * 统计各知识点的题目数量
 */
export function countQuestionsByKnowledgePoint(
  mappings: QuestionKnowledgeMapping[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of mappings) {
    for (const nodeId of m.knowledgeNodeIds) {
      counts.set(nodeId, (counts.get(nodeId) || 0) + 1);
    }
  }
  return counts;
}

/**
 * 统计各知识点的真题出现次数
 * 只统计 subject === '408计算机统考' 的题目
 */
export function countExamFrequency(
  mappings: QuestionKnowledgeMapping[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of mappings) {
    // 只统计真题
    if (m.subject === '408计算机统考') {
      for (const nodeId of m.knowledgeNodeIds) {
        counts.set(nodeId, (counts.get(nodeId) || 0) + 1);
      }
    }
  }
  return counts;
}
