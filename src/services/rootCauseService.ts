/**
 * 根因知识点溯源服务（B模块）
 * 基于知识DAG的BFS推理，找到导致错题的最底层前置薄弱知识点
 */
import type { KnowledgeNode } from '@/types';
import { ROOT_CAUSE_CONFIG, PROPAGATION_CONFIG } from '@/config/adaptiveLearningConfig';

export interface PrerequisiteDAG {
  prereq: Map<string, string[]>;
  successors: Map<string, string[]>;
  nodeMap: Map<string, KnowledgeNode>;
}

export type MasteryMap = Map<string, number>;

interface HistorySimple {
  nodeId?: string;
  isCorrect: boolean;
}

interface RootCauseCandidate {
  nodeId: string;
  score: number;
  depth: number;
  path: string[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 从知识点列表构建前置/后继双向索引DAG
 */
export function buildPrerequisiteDAG(nodes: KnowledgeNode[]): PrerequisiteDAG {
  const prereq = new Map<string, string[]>();
  const successors = new Map<string, string[]>();
  const nodeMap = new Map<string, KnowledgeNode>();

  for (const n of nodes) {
    prereq.set(n.id, [...(n.prerequisites || [])]);
    successors.set(n.id, []);
    nodeMap.set(n.id, n);
  }

  for (const n of nodes) {
    for (const p of n.prerequisites || []) {
      let succList = successors.get(p);
      if (!succList) {
        succList = [];
        successors.set(p, succList);
      }
      succList.push(n.id);
    }
  }

  return { prereq, successors, nodeMap };
}

/**
 * 计算节点最近N次正确率
 */
function calcRecentAccuracy(records: HistorySimple[], nodeId: string, window: number): number {
  const nodeRecords = records.filter(r => r.nodeId === nodeId).slice(-window);
  if (nodeRecords.length === 0) return -1;
  const correct = nodeRecords.filter(r => r.isCorrect).length;
  return correct / nodeRecords.length;
}

/**
 * BFS遍历前置节点，收集所有候选根因
 */
function bfsPrerequisites(
  startNodeId: string,
  dag: PrerequisiteDAG,
  maxDepth: number,
): { nodeId: string; depth: number; path: string[] }[] {
  const result: { nodeId: string; depth: number; path: string[] }[] = [];
  const visited = new Set<string>();
  const queue: { nodeId: string; depth: number; path: string[] }[] = [
    { nodeId: startNodeId, depth: 0, path: [startNodeId] },
  ];
  visited.add(startNodeId);

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    if (current.depth > 0) {
      result.push(current);
    }
    if (current.depth >= maxDepth) continue;

    const prereqs = dag.prereq.get(current.nodeId) || [];
    for (const p of prereqs) {
      if (visited.has(p)) continue;
      visited.add(p);
      queue.push({
        nodeId: p,
        depth: current.depth + 1,
        path: [...current.path, p],
      });
    }
  }

  return result;
}

/**
 * 根因溯源核心算法（5步）：
 * 1. 自我诊断：当前节点是否明显薄弱
 * 2. BFS遍历前置点
 * 3. 薄弱度评分（深度惩罚×考频加成）
 * 4. 根因判定
 * 5. 传播链构建
 */
export function findRootCause(
  wrongNodeId: string,
  masteryMap: MasteryMap,
  records: HistorySimple[],
  dag: PrerequisiteDAG,
  examFreqMap: Map<string, number>,
  options?: { maxDepth?: number; deepTrace?: boolean },
): {
  rootCauseNodeId: string;
  confidence: number;
  propagationPath: string[];
  depthReached: number;
} {
  const cfg = ROOT_CAUSE_CONFIG;
  const maxDepth = options?.deepTrace ? cfg.DEEP_TRACE_DEPTH : cfg.MAX_TRACE_DEPTH;

  if (!dag.nodeMap.has(wrongNodeId)) {
    return {
      rootCauseNodeId: wrongNodeId,
      confidence: 0.5,
      propagationPath: [wrongNodeId],
      depthReached: 0,
    };
  }

  const prereqs = dag.prereq.get(wrongNodeId) || [];
  if (prereqs.length === 0) {
    const selfMastery = masteryMap.get(wrongNodeId) ?? 0.5;
    return {
      rootCauseNodeId: wrongNodeId,
      confidence: selfMastery < cfg.PREREQ_WEAK_THRESHOLD ? 0.8 : 0.5,
      propagationPath: [wrongNodeId],
      depthReached: 0,
    };
  }

  const recentAccuracy = calcRecentAccuracy(records, wrongNodeId, cfg.SELF_WEAK_WINDOW);
  const selfMastery = masteryMap.get(wrongNodeId) ?? 0.5;
  const isSelfWeak = (recentAccuracy >= 0 && recentAccuracy < cfg.SELF_WEAK_ACCURACY)
    || selfMastery < cfg.PREREQ_WEAK_THRESHOLD;

  if (isSelfWeak) {
    const prereqsAllWeak = prereqs.every(p => (masteryMap.get(p) ?? 0.5) >= cfg.PREREQ_WEAK_THRESHOLD);
    if (prereqsAllWeak) {
      return {
        rootCauseNodeId: wrongNodeId,
        confidence: 0.6,
        propagationPath: [wrongNodeId],
        depthReached: 0,
      };
    }
  }

  const candidates = bfsPrerequisites(wrongNodeId, dag, maxDepth);
  const maxExamFreq = Math.max(1, ...Array.from(examFreqMap.values()).concat([1]));

  const scored: RootCauseCandidate[] = [];
  for (const c of candidates) {
    const m = masteryMap.get(c.nodeId) ?? 0.5;
    const weakness = 1 - m;
    if (weakness < cfg.PREREQ_WEAK_THRESHOLD) continue;

    const depthPenalty = cfg.DEPTH_PENALTY[Math.min(c.depth - 1, cfg.DEPTH_PENALTY.length - 1)] ?? PROPAGATION_CONFIG.SUCCESSOR_STRENGTH[2];
    const freq = examFreqMap.get(c.nodeId) ?? 0;
    const freqBonus = freq / maxExamFreq;

    const score = weakness * depthPenalty * (1 + freqBonus * 0.5);
    scored.push({ nodeId: c.nodeId, score, depth: c.depth, path: c.path });
  }

  scored.sort((a, b) => b.score - a.score);

  const best = scored.length > 0 ? scored[0] : null;
  if (!best || best.score < cfg.MIN_ROOT_CAUSE_SCORE) {
    return {
      rootCauseNodeId: wrongNodeId,
      confidence: clamp(selfMastery < 0.5 ? 0.5 : 0.3, 0, 1),
      propagationPath: [wrongNodeId],
      depthReached: 0,
    };
  }

  const pathToWrong = [...best.path.slice().reverse(), wrongNodeId];
  const uniquePath = [...new Set(pathToWrong)];
  const confidence = clamp(0.5 + best.score * 0.5, 0, 0.95);

  return {
    rootCauseNodeId: best.nodeId,
    confidence,
    propagationPath: uniquePath,
    depthReached: best.depth,
  };
}

/**
 * 漏洞传播掌握度修正
 * 沿DAG正向（后继节点）传播惩罚，三级衰减
 */
export function propagateMasteryPenalty(
  rootCauseNodeId: string,
  rootMastery: number,
  dag: PrerequisiteDAG,
  currentMastery: MasteryMap,
): Map<string, number> {
  const cfg = PROPAGATION_CONFIG;
  const penalty = (1 - rootMastery) * cfg.BASE_PENALTY_COEF;
  const updates = new Map<string, number>();
  const visited = new Set<string>([rootCauseNodeId]);
  const queue: { nodeId: string; depth: number }[] = [
    { nodeId: rootCauseNodeId, depth: 0 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) continue;
    const depth = cur.depth;
    if (depth >= cfg.MAX_PROPAGATION_DEPTH) continue;

    const strengthIdx = Math.min(depth, cfg.SUCCESSOR_STRENGTH.length - 1);
    const strength = cfg.SUCCESSOR_STRENGTH[strengthIdx] ?? 1;
    const succs = dag.successors.get(cur.nodeId) || [];

    for (const s of succs) {
      if (visited.has(s)) continue;
      visited.add(s);

      const oldM = currentMastery.get(s) ?? 0.5;
      const newM = Math.max(cfg.MIN_MASTERY, oldM * (1 - penalty * strength));
      updates.set(s, newM);

      queue.push({ nodeId: s, depth: depth + 1 });
    }
  }

  return updates;
}
