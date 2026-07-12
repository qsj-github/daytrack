import { describe, it, expect } from 'vitest';
import { findRootCause, buildPrerequisiteDAG, propagateMasteryPenalty, type MasteryMap } from '../rootCauseService';
import { ROOT_CAUSE_CONFIG, PROPAGATION_CONFIG } from '@/config/adaptiveLearningConfig';
import type { KnowledgeNode } from '@/types';

function makeNode(id: string, prerequisites: string[] = [], difficulty: 'easy' | 'medium' | 'hard' = 'medium'): KnowledgeNode {
  return {
    id,
    subject: 'operating-system',
    label: id,
    parentId: null,
    level: 2,
    difficulty,
    prerequisites,
    relatedQuestions: [],
  };
}

describe('rootCauseService 根因溯源DAG算法', () => {

  const testNodes: KnowledgeNode[] = [
    makeNode('os-2-1', []),
    makeNode('os-2-2', ['os-2-1'], 'hard'),
    makeNode('os-2-3', ['os-2-1'], 'hard'),
    makeNode('os-2-4', ['os-2-3'], 'hard'),
    makeNode('os-3-1', []),
    makeNode('os-3-2', ['os-3-1']),
    makeNode('os-3-3', ['os-3-2'], 'hard'),
    makeNode('os-3-4', ['os-3-3'], 'hard'),
    makeNode('os-3-5', ['os-3-4'], 'hard'),
  ];

  describe('buildPrerequisiteDAG', () => {
    it('构建双向索引：子→父(前置)和父→子(后继)', () => {
      const dag = buildPrerequisiteDAG(testNodes);
      expect(dag.prereq.get('os-2-4')).toEqual(['os-2-3']);
      expect(dag.successors.get('os-2-1')?.sort()).toEqual(['os-2-2', 'os-2-3']);
      expect(dag.successors.get('os-2-3')).toEqual(['os-2-4']);
    });

    it('孤立节点（无前置无后继）正确处理', () => {
      const dag = buildPrerequisiteDAG([makeNode('isolated', [])]);
      expect(dag.prereq.get('isolated')).toEqual([]);
      expect(dag.successors.get('isolated')).toEqual([]);
    });
  });

  describe('findRootCase 5步溯源算法', () => {
    it('Case1: 当前知识点自身薄弱（最近正确率<40%）→返回自身', () => {
      const dag = buildPrerequisiteDAG(testNodes);
      const mastery: MasteryMap = new Map([
        ['os-2-4', 0.3],
        ['os-2-3', 0.8],
        ['os-2-1', 0.9],
      ]);
      const records = [
        { questionId: 'q1', nodeId: 'os-2-4', isCorrect: false },
        { questionId: 'q2', nodeId: 'os-2-4', isCorrect: false },
        { questionId: 'q3', nodeId: 'os-2-4', isCorrect: true },
        { questionId: 'q4', nodeId: 'os-2-4', isCorrect: false },
        { questionId: 'q5', nodeId: 'os-2-4', isCorrect: false },
      ];
      const examFreq = new Map<string, number>();
      const result = findRootCause('os-2-4', mastery, records, dag, examFreq);
      expect(result.rootCauseNodeId).toBe('os-2-4');
      expect(result.confidence).toBeGreaterThan(0.5);
    });

    it('Case2: 一级前置点明显薄弱→返回一级前置点', () => {
      const dag = buildPrerequisiteDAG(testNodes);
      const mastery: MasteryMap = new Map([
        ['os-2-4', 0.6],
        ['os-2-3', 0.2],
        ['os-2-1', 0.9],
      ]);
      const records: Array<{ questionId: string; nodeId?: string; isCorrect: boolean }> = [];
      const examFreq = new Map<string, number>();
      const result = findRootCause('os-2-4', mastery, records, dag, examFreq);
      expect(result.rootCauseNodeId).toBe('os-2-3');
      expect(result.propagationPath).toContain('os-2-3');
      expect(result.propagationPath).toContain('os-2-4');
    });

    it('Case3: 二级前置点薄弱、一级还可以→溯源到二级（深度惩罚生效）', () => {
      const shortChain: KnowledgeNode[] = [
        makeNode('c-1', []),
        makeNode('c-2', ['c-1']),
        makeNode('c-3', ['c-2'], 'hard'),
        makeNode('c-4', ['c-3'], 'hard'),
      ];
      const dag = buildPrerequisiteDAG(shortChain);
      const mastery: MasteryMap = new Map([
        ['c-4', 0.6],
        ['c-3', 0.7],
        ['c-2', 0.65],
        ['c-1', 0.15],
      ]);
      const records: Array<{ questionId: string; nodeId?: string; isCorrect: boolean }> = [];
      const examFreq = new Map<string, number>();
      const result = findRootCause('c-4', mastery, records, dag, examFreq);
      expect(result.rootCauseNodeId).toBe('c-1');
      expect(result.depthReached).toBeGreaterThanOrEqual(2);
    });

    it('Case4: 考频高的前置点在同等薄弱度下优先', () => {
      const dag = buildPrerequisiteDAG(testNodes);
      const mastery: MasteryMap = new Map([
        ['os-2-4', 0.6],
        ['os-2-3', 0.3],
        ['os-2-2', 0.3],
        ['os-2-1', 0.9],
      ]);
      const records: Array<{ questionId: string; nodeId?: string; isCorrect: boolean }> = [];
      const examFreq = new Map<string, number>([
        ['os-2-3', 10],
        ['os-2-2', 2],
      ]);
      const result = findRootCause('os-2-4', mastery, records, dag, examFreq);
      expect(result.rootCauseNodeId).toBe('os-2-3');
    });

    it('Case5: 溯源深度不超过MAX_TRACE_DEPTH', () => {
      const dag = buildPrerequisiteDAG(testNodes);
      const mastery: MasteryMap = new Map([
        ['os-3-5', 0.5],
        ['os-3-4', 0.5],
        ['os-3-3', 0.5],
        ['os-3-2', 0.5],
        ['os-3-1', 0.5],
      ]);
      const records: Array<{ questionId: string; nodeId?: string; isCorrect: boolean }> = [];
      const examFreq = new Map<string, number>();
      const result = findRootCause('os-3-5', mastery, records, dag, examFreq);
      expect(result.depthReached).toBeLessThanOrEqual(ROOT_CAUSE_CONFIG.MAX_TRACE_DEPTH);
    });

    it('Case6: 所有前置点都掌握（weakScore < MIN_ROOT_CAUSE_SCORE）→返回当前点', () => {
      const dag = buildPrerequisiteDAG(testNodes);
      const mastery: MasteryMap = new Map([
        ['os-2-4', 0.5],
        ['os-2-3', 0.95],
        ['os-2-1', 0.95],
      ]);
      const records: Array<{ questionId: string; nodeId?: string; isCorrect: boolean }> = [];
      const examFreq = new Map<string, number>();
      const result = findRootCause('os-2-4', mastery, records, dag, examFreq);
      expect(result.rootCauseNodeId).toBe('os-2-4');
    });

    it('Case7: 孤立节点（无前置依赖）→直接返回自身', () => {
      const singleNode = [makeNode('solo', [])];
      const dag = buildPrerequisiteDAG(singleNode);
      const mastery: MasteryMap = new Map([['solo', 0.3]]);
      const records: Array<{ questionId: string; nodeId?: string; isCorrect: boolean }> = [];
      const examFreq = new Map<string, number>();
      const result = findRootCause('solo', mastery, records, dag, examFreq);
      expect(result.rootCauseNodeId).toBe('solo');
      expect(result.propagationPath).toEqual(['solo']);
    });

    it('Case8: 置信度始终在[0,1]区间', () => {
      const dag = buildPrerequisiteDAG(testNodes);
      const scenarios = [
        { wrong: 'os-2-4', mastery: [['os-2-4', 0.3], ['os-2-3', 0.8], ['os-2-1', 0.9]] },
        { wrong: 'os-2-4', mastery: [['os-2-4', 0.6], ['os-2-3', 0.2], ['os-2-1', 0.9]] },
        { wrong: 'os-3-5', mastery: [['os-3-5', 0.6], ['os-3-4', 0.7], ['os-3-3', 0.7], ['os-3-2', 0.65], ['os-3-1', 0.15]] },
        { wrong: 'os-2-4', mastery: [['os-2-4', 0.5], ['os-2-3', 0.95], ['os-2-1', 0.95]] },
      ];
      for (const s of scenarios) {
        const masteryMap = new Map<string, number>(s.mastery as [string, number][]);
        const result = findRootCause(s.wrong, masteryMap, [], dag, new Map());
        expect(result.confidence).toBeGreaterThanOrEqual(0);
        expect(result.confidence).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('propagateMasteryPenalty 漏洞传播修正', () => {
    const chain: KnowledgeNode[] = [
      makeNode('root', []),
      makeNode('l1', ['root']),
      makeNode('l2', ['l1']),
      makeNode('l3', ['l2']),
      makeNode('l4', ['l3']),
    ];

    it('一级后继惩罚最重(0.8)，三级衰减', () => {
      const dag = buildPrerequisiteDAG(chain);
      const mastery: MasteryMap = new Map([
        ['root', 0.2],
        ['l1', 0.9],
        ['l2', 0.9],
        ['l3', 0.9],
        ['l4', 0.9],
      ]);
      const updates = propagateMasteryPenalty('root', 0.2, dag, mastery);
      const penalty = (1 - 0.2) * PROPAGATION_CONFIG.BASE_PENALTY_COEF;
      expect(updates.get('l1')).toBeCloseTo(0.9 * (1 - penalty * 0.8), 5);
      expect(updates.get('l2')).toBeCloseTo(0.9 * (1 - penalty * 0.4), 5);
      expect(updates.get('l3')).toBeCloseTo(0.9 * (1 - penalty * 0.15), 5);
    });

    it('传播不超过MAX_PROPAGATION_DEPTH=3级', () => {
      const dag = buildPrerequisiteDAG(chain);
      const mastery: MasteryMap = new Map([
        ['root', 0.1], ['l1', 0.8], ['l2', 0.8], ['l3', 0.8], ['l4', 0.8],
      ]);
      const updates = propagateMasteryPenalty('root', 0.1, dag, mastery);
      expect(updates.has('l4')).toBe(false);
    });

    it('掌握度保底MIN_MASTERY=0.1不清零', () => {
      const dag = buildPrerequisiteDAG([makeNode('r', []), makeNode('c', ['r'])]);
      const mastery: MasteryMap = new Map([['r', 0.0], ['c', 0.15]]);
      const updates = propagateMasteryPenalty('r', 0.0, dag, mastery);
      expect(updates.get('c')).toBeGreaterThanOrEqual(PROPAGATION_CONFIG.MIN_MASTERY);
    });

    it('环检测：已访问节点不重复处理', () => {
      const cyclicNodes: KnowledgeNode[] = [
        { id: 'a', subject: 'os', label: 'a', parentId: null, level: 2, difficulty: 'medium', prerequisites: ['b'], relatedQuestions: [] },
        { id: 'b', subject: 'os', label: 'b', parentId: null, level: 2, difficulty: 'medium', prerequisites: ['a'], relatedQuestions: [] },
      ];
      const dag = buildPrerequisiteDAG(cyclicNodes);
      const mastery: MasteryMap = new Map([['a', 0.3], ['b', 0.8]]);
      expect(() => propagateMasteryPenalty('a', 0.3, dag, mastery)).not.toThrow();
    });
  });
});
