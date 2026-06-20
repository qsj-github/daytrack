/**
 * 二轮复习推荐服务
 * 基于考频、错误率、遗忘度、难度缺口的多因子加权推荐
 */

import { KNOWLEDGE_TREES } from '../data/knowledge';
import { mapQuestionToKnowledgePoints } from './knowledgeMappingService';
import { getTextbookQuestions, getExamQuestions, getQuestionById, getAvailableYears } from '../data/questions';
import { db } from '../lib/db';
import { useAuthStore } from '../store/useAuthStore';
import type { KnowledgeNode, PracticeRecord } from '../types';

/** 单个知识点的推荐评分 */
export interface KnowledgeRecommendation {
  nodeId: string;
  label: string;
  chapter: string;
  score: number;
  examFreq: number;
  errorRate: number;
  forgetting: number;
  difficultyGap: number;
  questionCount: number;
  wrongCount: number;
}

/** 权重配置 */
const WEIGHTS = {
  examFreq: 0.3,
  errorRate: 0.3,
  forgetting: 0.25,
  difficultyGap: 0.15,
};

/** 获取所有叶子知识点 (level=2) */
function getLeafNodes(subject: string): KnowledgeNode[] {
  const tree = KNOWLEDGE_TREES[subject];
  if (!tree) return [];
  return tree.filter(n => n.level === 2);
}

/** 统计真题考频 (每个知识点在真题中出现的次数) */
function computeExamFreqMap(): Map<string, number> {
  const freqMap = new Map<string, number>();
  const years = getAvailableYears();

  for (const year of years) {
    const examQs = getExamQuestions(year);
    for (const q of examQs) {
      const mapping = mapQuestionToKnowledgePoints(q);
      for (const nodeId of mapping.knowledgeNodeIds) {
        freqMap.set(nodeId, (freqMap.get(nodeId) || 0) + 1);
      }
    }
  }

  return freqMap;
}

/** 获取用户练习记录 */
async function getUserRecords(subject: string): Promise<PracticeRecord[]> {
  const userId = useAuthStore.getState().currentUser?.id || 'main';
  return db.practiceRecords
    .where('userId').equals(userId)
    .and(r => r.subject === subject)
    .toArray();
}

/** 映射教材题目到知识点 */
function buildQuestionKnowledgeMap(subject: string): Map<string, string[]> {
  const textbookQs = getTextbookQuestions(subject);
  const map = new Map<string, string[]>();

  for (const q of textbookQs) {
    const mapping = mapQuestionToKnowledgePoints(q);
    if (mapping.knowledgeNodeIds.length > 0) {
      map.set(q.id, mapping.knowledgeNodeIds);
    }
  }

  return map;
}

/**
 * 计算二轮复习推荐
 *
 * score = examFreq × 0.3 + errorRate × 0.3 + forgetting × 0.25 + difficultyGap × 0.15
 */
export async function computeRound2Recommendations(
  subject: string,
  topN: number = 20,
): Promise<KnowledgeRecommendation[]> {
  const leafNodes = getLeafNodes(subject);
  if (leafNodes.length === 0) return [];

  // 预计算：考频
  const examFreqMap = computeExamFreqMap();
  const maxExamFreq = Math.max(1, ...examFreqMap.values());

  // 预计算：用户练习记录
  const records = await getUserRecords(subject);
  const questionKnowledgeMap = buildQuestionKnowledgeMap(subject);

  // 预计算：各知识点的答题统计
  const nodeStats = new Map<string, { total: number; correct: number; difficulties: Set<string> }>();
  for (const node of leafNodes) {
    nodeStats.set(node.id, { total: 0, correct: 0, difficulties: new Set() });
  }

  for (const record of records) {
    const nodeIds = questionKnowledgeMap.get(record.questionId) || [];
    // 如果题目有 nodeId 直接用
    if (record.nodeId) nodeIds.push(record.nodeId);

    for (const nodeId of [...new Set(nodeIds)]) {
      const stats = nodeStats.get(nodeId);
      if (stats) {
        stats.total++;
        if (record.isCorrect) stats.correct++;
        // 通过题目获取难度
        const question = getQuestionById(record.questionId);
        if (question?.difficulty) stats.difficulties.add(question.difficulty);
      }
    }
  }

  // 计算各因子并归一化
  const recommendations: KnowledgeRecommendation[] = [];

  for (const node of leafNodes) {
    const stats = nodeStats.get(node.id)!;

    // 1. 考频 (归一化到 0-1)
    const examFreq = (examFreqMap.get(node.id) || 0) / maxExamFreq;

    // 2. 错误率 (0-1)
    const errorRate = stats.total > 0 ? 1 - (stats.correct / stats.total) : 0.5;

    // 3. 遗忘度 (基于答题时间衰减)
    let forgetting = 0.5; // 默认中等遗忘
    const nodeRecords = records.filter(r => {
      const nodeIds = questionKnowledgeMap.get(r.questionId) || [];
      if (r.nodeId) nodeIds.push(r.nodeId);
      return nodeIds.includes(node.id);
    });
    if (nodeRecords.length > 0) {
      const lastPractice = Math.max(...nodeRecords.map(r => r.answeredAt));
      const daysSincePractice = (Date.now() - lastPractice) / (1000 * 60 * 60 * 24);
      // 艾宾浩斯遗忘曲线近似: 1 - e^(-t/7)
      forgetting = 1 - Math.exp(-daysSincePractice / 7);
    }

    // 4. 难度缺口 (用户只做了简单题但没做难题)
    const difficulties = stats.difficulties;
    let difficultyGap = 0;
    if (difficulties.size > 0) {
      if (!difficulties.has('hard') && difficulties.size < 3) difficultyGap = 0.8;
      else if (!difficulties.has('hard')) difficultyGap = 0.5;
      else difficultyGap = 0.2;
    } else {
      difficultyGap = 0.6; // 没做过，中等优先级
    }

    // 综合评分
    const score =
      examFreq * WEIGHTS.examFreq +
      errorRate * WEIGHTS.errorRate +
      forgetting * WEIGHTS.forgetting +
      difficultyGap * WEIGHTS.difficultyGap;

    recommendations.push({
      nodeId: node.id,
      label: node.label,
      chapter: node.chapter || '',
      score,
      examFreq: examFreqMap.get(node.id) || 0,
      errorRate: stats.total > 0 ? Math.round((1 - stats.correct / stats.total) * 100) : 0,
      forgetting: Math.round(forgetting * 100),
      difficultyGap: Math.round(difficultyGap * 100),
      questionCount: stats.total,
      wrongCount: stats.total - stats.correct,
    });
  }

  // 按分数降序排列
  recommendations.sort((a, b) => b.score - a.score);

  return recommendations.slice(0, topN);
}
