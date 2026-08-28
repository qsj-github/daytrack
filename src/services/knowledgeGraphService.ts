/**
 * 知识图谱服务
 * Ebbinghaus 遗忘曲线 + 掌握度评分 + 图谱数据生成
 */
import { db } from '@/lib/db';
import { getTextbookQuestions } from '@/data/questions';
import type { PracticeRecord, PracticeQuestion } from '@/types';
import {
  WANGDAO_SUBJECT_IDS,
  isExam408Id,
  toSubjectName,
} from './subjectConstants';

// ==================== 类型 ====================

export interface ChapterMastery {
  subject: string;
  chapter: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  accuracy: number;          // 0-1
  masteryScore: number;      // 0-100，综合掌握度
  lastAttemptedAt: number;
  forgettingRate: number;    // 0-1，遗忘速率
  needsReview: boolean;
}

export interface KnowledgeNode {
  id: string;
  label: string;
  subject: string;
  chapter: string;
  mastery: number;           // 0-100
  size: number;              // 节点大小（关联题量）
  color: string;             // 掌握度颜色
}

export interface KnowledgeEdge {
  source: string;
  target: string;
  weight: number;            // 关联强度
}

export interface KnowledgeGraphData {
  nodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  subjects: string[];
}

export interface ForgettingCurvePoint {
  day: number;
  retention: number;         // 0-1，记忆保留率
}

// ==================== Ebbinghaus 遗忘曲线 ====================

/**
 * 计算记忆保留率（Ebbinghaus 模型）
 * R = e^(-t/S)，t=经过天数，S=稳定性
 */
export function calcRetention(daysSinceReview: number, stability = 1): number {
  if (daysSinceReview <= 0) return 1;
  return Math.exp(-daysSinceReview / stability);
}

/**
 * 生成遗忘曲线数据点（用于图表）
 */
export function getForgettingCurvePoints(stability = 1, days = 30): ForgettingCurvePoint[] {
  return Array.from({ length: days + 1 }, (_, i) => ({
    day: i,
    retention: calcRetention(i, stability),
  }));
}

/**
 * 基于复习次数计算稳定性（S）
 * 每次成功复习，稳定性翻倍
 */
function calcStability(reviewedCount: number, avgQuality: number): number {
  // 基础稳定性 1 天，每次成功复习（quality >= 3）翻倍
  // quality 越高，稳定性增长越快
  const qualityMultiplier = Math.max(0.5, avgQuality / 3);
  return Math.pow(2, reviewedCount) * qualityMultiplier;
}

// ==================== 掌握度评分 ====================

/**
 * 计算单章节掌握度
 * 综合考虑：正确率 + 复习次数 + 遗忘曲线 + 时效性
 */
export function calcChapterMastery(
  subject: string,
  chapter: string,
  records: PracticeRecord[],
): ChapterMastery {
  const chapterRecords = records.filter(
    r => r.subject === subject && r.chapter === chapter
  );

  const totalQuestions = getTextbookQuestions(subject).filter(
    (q: PracticeQuestion) => q.chapter === chapter
  ).length;

  const attempted = new Set(chapterRecords.map(r => r.questionId)).size;
  const correct = chapterRecords.filter(r => r.isCorrect).length;
  const total = chapterRecords.length;

  // 正确率
  const accuracy = total > 0 ? correct / total : 0;

  // 平均质量（SM-2 quality 映射）
  const avgQuality = total > 0
    ? chapterRecords.reduce((s, r) => s + (r.sm2LastQuality ?? (r.isCorrect ? 4 : 1)), 0) / total
    : 0;

  // 复习次数
  const avgReviewCount = total > 0
    ? chapterRecords.reduce((s, r) => s + r.reviewedCount, 0) / total
    : 0;

  // 遗忘因子
  const lastAttempted = chapterRecords.length > 0
    ? Math.max(...chapterRecords.map(r => r.answeredAt))
    : 0;
  const daysSince = lastAttempted > 0 ? (Date.now() - lastAttempted) / (1000 * 60 * 60 * 24) : 999;
  const stability = calcStability(avgReviewCount, avgQuality);
  const retention = calcRetention(daysSince, stability);

  // 综合掌握度 = 正确率 * 40 + 覆盖率 * 30 + 记忆保留率 * 30
  const coverageRate = totalQuestions > 0 ? attempted / totalQuestions : 0;
  const masteryScore = Math.round(
    accuracy * 40 + coverageRate * 30 + retention * 30
  );

  // 遗忘速率（稳定性越低，遗忘越快）
  const forgettingRate = 1 - Math.min(1, stability / 10);

  // 是否需要复习：记忆保留率 < 60% 或 掌握度 < 50
  const needsReview = retention < 0.6 || masteryScore < 50;

  return {
    subject,
    chapter,
    totalQuestions,
    attempted,
    correct,
    accuracy,
    masteryScore,
    lastAttemptedAt: lastAttempted,
    forgettingRate,
    needsReview,
  };
}

// ==================== 图谱数据 ====================

// 掌握度 → 颜色
function masteryColor(mastery: number): string {
  if (mastery >= 80) return '#22c55e'; // green
  if (mastery >= 60) return '#eab308'; // yellow
  if (mastery >= 40) return '#f97316'; // orange
  return '#ef4444'; // red
}

// 掌握度 → 节点大小
function masterySize(mastery: number, attempted: number): number {
  return Math.max(20, Math.min(60, 20 + attempted * 2 + mastery * 0.2));
}

/**
 * 生成知识图谱数据
 */
export async function getKnowledgeGraph(userId: string): Promise<KnowledgeGraphData> {
  const records = await db.practiceRecords.where('userId').equals(userId).toArray();
  const subjects = [...new Set(records.map(r => r.subject))];

  const nodes: KnowledgeNode[] = [];
  const edges: KnowledgeEdge[] = [];

  // 每个 subject+chapter 生成一个节点
  const chapterMap = new Map<string, PracticeRecord[]>();
  for (const r of records) {
    const key = `${r.subject}|${r.chapter || '未分类'}`;
    let chapterList = chapterMap.get(key);
    if (!chapterList) {
      chapterList = [];
      chapterMap.set(key, chapterList);
    }
    chapterList.push(r);
  }

  for (const [key] of chapterMap) {
    const [subject, chapter] = key.split('|');
    if (subject === undefined || chapter === undefined) continue;
    const mastery = calcChapterMastery(subject, chapter, records);

    nodes.push({
      id: key,
      label: chapter,
      subject,
      chapter,
      mastery: mastery.masteryScore,
      size: masterySize(mastery.masteryScore, mastery.attempted),
      color: masteryColor(mastery.masteryScore),
    });
  }

  // 同科目的章节之间生成边（相邻章节关联更强）
  const subjectChapters = new Map<string, string[]>();
  for (const n of nodes) {
    let subjectChapterIds = subjectChapters.get(n.subject);
    if (!subjectChapterIds) {
      subjectChapterIds = [];
      subjectChapters.set(n.subject, subjectChapterIds);
    }
    subjectChapterIds.push(n.id);
  }

  for (const [, chapterIds] of subjectChapters) {
    for (let i = 0; i < chapterIds.length - 1; i++) {
      const source = chapterIds[i];
      const target = chapterIds[i + 1];
      if (source === undefined || target === undefined) continue;
      edges.push({
        source,
        target,
        weight: 0.8,
      });
      // 跳一章也有弱关联
      if (i + 2 < chapterIds.length) {
        const jump = chapterIds[i + 2];
        if (jump === undefined) continue;
        edges.push({
          source,
          target: jump,
          weight: 0.3,
        });
      }
    }
  }

  return { nodes, edges, subjects };
}

/**
 * 获取所有章节掌握度（用于热力图）
 */
export async function getAllChapterMastery(userId: string): Promise<ChapterMastery[]> {
  const records = await db.practiceRecords.where('userId').equals(userId).toArray();

  // 获取所有有题目的 subject+chapter 组合
  const { TEXTBOOK_SUBJECTS } = await import('@/data/questions/subjectsConfig');
  const results: ChapterMastery[] = [];

  for (const cfg of TEXTBOOK_SUBJECTS) {
    const questions = getTextbookQuestions(cfg.id);
    const chapters = [...new Set(questions.map((q: PracticeQuestion) => q.chapter || '未分类'))];
    // 记录里存的是中文名，calcChapterMastery 内部用 r.subject === subject 过滤
    const subjectName = toSubjectName(cfg.id);

    for (const chapter of chapters) {
      results.push(calcChapterMastery(subjectName, chapter, records));
    }
  }

  return results.sort((a, b) => a.masteryScore - b.masteryScore);
}

/**
 * 获取需要复习的章节（按紧迫度排序）
 */
export async function getReviewPriorities(userId: string, limit = 10): Promise<ChapterMastery[]> {
  const all = await getAllChapterMastery(userId);
  return all
    .filter(m => m.needsReview)
    .sort((a, b) => a.masteryScore - b.masteryScore)
    .slice(0, limit);
}

// ==================== 节点级掌握度（新增） ====================

export interface NodeMastery {
  nodeId: string;
  label: string;
  subject: string;
  chapter: string;
  examFrequency: number;       // 真题出现次数
  totalQuestions: number;       // 关联题量
  attempted: number;            // 已练题量
  correct: number;              // 答对数
  accuracy: number;             // 0-1
  masteryScore: number;         // 0-100
  needsReview: boolean;
  difficulty: 'easy' | 'medium' | 'hard';
  recommendedQuestionIds: string[];  // 推荐题目
}

import type { QuestionKnowledgeMapping } from './knowledgeMappingService';

let _mappingCache: QuestionKnowledgeMapping[] | null = null;
let _mappingCacheTime = 0;

/**
 * 获取所有题目的知识点映射（带60s缓存）
 */
async function getAllMappings(): Promise<QuestionKnowledgeMapping[]> {
  const now = Date.now();
  if (_mappingCache && now - _mappingCacheTime < 60_000) return _mappingCache;

  const { initQuestionBank, getTextbookQuestions, getExamSources, loadExamQuestionsById } = await import('@/data/questions');
  const { batchMapQuestions } = await import('./knowledgeMappingService');
  await initQuestionBank();

  const allQuestions: PracticeQuestion[] = [];

  // 教材题
  const subjects = WANGDAO_SUBJECT_IDS;
  for (const s of subjects) {
    allQuestions.push(...getTextbookQuestions(s));
  }

  // 真题（只加载408真题，排除数学/英语，避免考频污染）
  try {
    const exams = getExamSources();
    for (const exam of exams) {
      // 只加载408计算机统考真题
      if (!isExam408Id(exam.id)) continue;
      try {
        const eq = await loadExamQuestionsById(exam.id);
        allQuestions.push(...eq);
      } catch { /* skip */ }
    }
  } catch { /* skip */ }

  _mappingCache = batchMapQuestions(allQuestions);
  _mappingCacheTime = now;
  return _mappingCache;
}

/**
 * 获取考频Map
 */
export async function getExamFrequencyMap(): Promise<Map<string, number>> {
  const { countExamFrequency } = await import('./knowledgeMappingService');
  const mappings = await getAllMappings();
  return countExamFrequency(mappings);
}

/**
 * 获取所有节点级掌握度（新公式：accuracy*35 + coverage*20 + retention*25 + examFreq*20）
 */
export async function getAllNodeMastery(userId: string): Promise<NodeMastery[]> {
  const [mappings, records, examFreq] = await Promise.all([
    getAllMappings(),
    db.practiceRecords.where('userId').equals(userId).toArray(),
    getExamFrequencyMap(),
  ]);

  const { KNOWLEDGE_TREES } = await import('@/data/knowledge');

  // 按nodeId聚合映射
  const nodeQuestionMap = new Map<string, string[]>();
  for (const m of mappings) {
    for (const nid of m.knowledgeNodeIds) {
      let mappedQuestionIds = nodeQuestionMap.get(nid);
      if (!mappedQuestionIds) {
        mappedQuestionIds = [];
        nodeQuestionMap.set(nid, mappedQuestionIds);
      }
      mappedQuestionIds.push(m.questionId);
    }
  }

  // 做题记录按questionId索引
  const recordMap = new Map<string, PracticeRecord[]>();
  for (const r of records) {
    let questionRecords = recordMap.get(r.questionId);
    if (!questionRecords) {
      questionRecords = [];
      recordMap.set(r.questionId, questionRecords);
    }
    questionRecords.push(r);
  }

  // 遍历所有叶节点
  const allNodes: NodeMastery[] = [];
  const maxExamFreq = Math.max(1, ...Array.from(examFreq.values()));

  for (const [treeId, tree] of Object.entries(KNOWLEDGE_TREES)) {
    const leaves = tree.filter(n => n.level >= 2);

    for (const node of leaves) {
      const qids = nodeQuestionMap.get(node.id) ?? [];
      const totalQuestions = qids.length;

      let attempted = 0, correct = 0, totalRecords = 0;
      let lastAttemptedAt = 0;
      let totalQuality = 0;
      let totalReviewCount = 0;

      for (const qid of qids) {
        const recs = recordMap.get(qid) ?? [];
        if (recs.length > 0) {
          attempted++;
          for (const r of recs) {
            totalRecords++;
            if (r.isCorrect) correct++;
            lastAttemptedAt = Math.max(lastAttemptedAt, r.answeredAt ?? 0);
            totalQuality += r.sm2LastQuality ?? (r.isCorrect ? 4 : 1);
            totalReviewCount += r.reviewedCount;
          }
        }
      }

      const accuracy = totalRecords > 0 ? correct / totalRecords : 0;
      const coverage = totalQuestions > 0 ? attempted / totalQuestions : 0;
      const avgQuality = totalRecords > 0 ? totalQuality / totalRecords : 0;
      const avgReviewCount = totalRecords > 0 ? totalReviewCount / totalRecords : 0;
      const daysSince = lastAttemptedAt > 0 ? (Date.now() - lastAttemptedAt) / (1000 * 60 * 60 * 24) : 999;
      const stability = Math.pow(2, avgReviewCount) * Math.max(0.5, avgQuality / 3);
      const retention = Math.exp(-daysSince / stability);
      const ef = examFreq.get(node.id) ?? 0;
      const examFreqNorm = ef / maxExamFreq; // 0-1

      // 公式：accuracy*35 + coverage*20 + retention*25 + examFreq*20
      const masteryScore = Math.round(
        accuracy * 35 + coverage * 20 + retention * 25 + examFreqNorm * 20
      );

      const needsReview = (retention < 0.6 && attempted > 0) || (masteryScore < 40 && attempted > 0);

      allNodes.push({
        nodeId: node.id,
        label: node.label,
        subject: treeId,
        chapter: node.chapter ?? '',
        examFrequency: ef,
        totalQuestions,
        attempted,
        correct,
        accuracy,
        masteryScore,
        needsReview,
        difficulty: node.difficulty ?? 'medium',
        recommendedQuestionIds: qids.slice(0, 5),
      });
    }
  }

  return allNodes;
}

/**
 * 获取薄弱知识点推荐
 */
export async function getWeakNodeRecommendations(
  userId: string,
  limit = 5,
): Promise<(NodeMastery & { recommendedQuestionIds: string[] })[]> {
  const all = await getAllNodeMastery(userId);
  return all
    .filter(n => n.needsReview)
    .sort((a, b) => {
      // 考频高的优先 + 掌握度低的优先
      const scoreA = a.examFrequency * 0.4 - a.masteryScore * 0.6;
      const scoreB = b.examFrequency * 0.4 - b.masteryScore * 0.6;
      return scoreB - scoreA;
    })
    .slice(0, limit);
}
