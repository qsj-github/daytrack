import type { KnowledgeNode } from '../../types';

/**
 * 数据结构知识图谱
 * 基于王道数据结构章节结构
 */
export const dataStructuresTree: KnowledgeNode[] = [
  // 第1章 线性表
  { id: 'ds-1', subject: 'data-structures', label: '数据结构', parentId: null, level: 0, difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-1-1', subject: 'data-structures', label: '线性表', parentId: 'ds-1', level: 1, chapter: '第1章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-1-1-1', subject: 'data-structures', label: '顺序表', parentId: 'ds-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-1-1-2', subject: 'data-structures', label: '链表', parentId: 'ds-1-1', level: 2, chapter: '第1章', difficulty: 'medium', prerequisites: ['ds-1-1-1'], relatedQuestions: [] },
  { id: 'ds-1-1-3', subject: 'data-structures', label: '栈和队列', parentId: 'ds-1-1', level: 2, chapter: '第1章', difficulty: 'medium', prerequisites: ['ds-1-1-1', 'ds-1-1-2'], relatedQuestions: [] },
  { id: 'ds-1-1-4', subject: 'data-structures', label: '数组和特殊矩阵', parentId: 'ds-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: ['ds-1-1-1'], relatedQuestions: [] },

  // 第2章 栈和队列
  { id: 'ds-2', subject: 'data-structures', label: '栈、队列和数组', parentId: 'ds-1', level: 1, chapter: '第2章', difficulty: 'medium', prerequisites: ['ds-1-1'], relatedQuestions: [] },
  { id: 'ds-2-1', subject: 'data-structures', label: '栈的应用', parentId: 'ds-2', level: 2, chapter: '第2章', difficulty: 'medium', prerequisites: ['ds-1-1-3'], relatedQuestions: [] },
  { id: 'ds-2-2', subject: 'data-structures', label: '队列的应用', parentId: 'ds-2', level: 2, chapter: '第2章', difficulty: 'easy', prerequisites: ['ds-1-1-3'], relatedQuestions: [] },
  { id: 'ds-2-3', subject: 'data-structures', label: '特殊矩阵压缩存储', parentId: 'ds-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['ds-1-1-4'], relatedQuestions: [] },

  // 第3章 树与二叉树
  { id: 'ds-3', subject: 'data-structures', label: '树与二叉树', parentId: 'ds-1', level: 1, chapter: '第3章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-3-1', subject: 'data-structures', label: '二叉树定义与性质', parentId: 'ds-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-3-2', subject: 'data-structures', label: '二叉树遍历', parentId: 'ds-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['ds-3-1'], relatedQuestions: [] },
  { id: 'ds-3-3', subject: 'data-structures', label: '二叉排序树', parentId: 'ds-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['ds-3-2'], relatedQuestions: [] },
  { id: 'ds-3-4', subject: 'data-structures', label: '平衡二叉树', parentId: 'ds-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['ds-3-3'], relatedQuestions: [] },
  { id: 'ds-3-5', subject: 'data-structures', label: '哈夫曼树', parentId: 'ds-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['ds-3-1'], relatedQuestions: [] },

  // 第4章 图
  { id: 'ds-4', subject: 'data-structures', label: '图', parentId: 'ds-1', level: 1, chapter: '第4章', difficulty: 'hard', prerequisites: ['ds-3'], relatedQuestions: [] },
  { id: 'ds-4-1', subject: 'data-structures', label: '图的存储', parentId: 'ds-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-4-2', subject: 'data-structures', label: '图的遍历', parentId: 'ds-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['ds-4-1', 'ds-1-1-3'], relatedQuestions: [] },
  { id: 'ds-4-3', subject: 'data-structures', label: '最小生成树', parentId: 'ds-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['ds-4-2'], relatedQuestions: [] },
  { id: 'ds-4-4', subject: 'data-structures', label: '最短路径', parentId: 'ds-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['ds-4-2'], relatedQuestions: [] },
  { id: 'ds-4-5', subject: 'data-structures', label: '拓扑排序', parentId: 'ds-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: ['ds-4-2'], relatedQuestions: [] },
  { id: 'ds-4-6', subject: 'data-structures', label: '关键路径', parentId: 'ds-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['ds-4-5'], relatedQuestions: [] },

  // 第5章 查找
  { id: 'ds-5', subject: 'data-structures', label: '查找', parentId: 'ds-1', level: 1, chapter: '第5章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-5-1', subject: 'data-structures', label: '顺序查找与折半查找', parentId: 'ds-5', level: 2, chapter: '第5章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-5-2', subject: 'data-structures', label: 'B树与B+树', parentId: 'ds-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['ds-3-1'], relatedQuestions: [] },
  { id: 'ds-5-3', subject: 'data-structures', label: '散列表', parentId: 'ds-5', level: 2, chapter: '第5章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },

  // 第6章 排序
  { id: 'ds-6', subject: 'data-structures', label: '排序', parentId: 'ds-1', level: 1, chapter: '第6章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-6-1', subject: 'data-structures', label: '插入排序', parentId: 'ds-6', level: 2, chapter: '第6章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-6-2', subject: 'data-structures', label: '交换排序', parentId: 'ds-6', level: 2, chapter: '第6章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-6-3', subject: 'data-structures', label: '选择排序', parentId: 'ds-6', level: 2, chapter: '第6章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-6-4', subject: 'data-structures', label: '归并排序与基数排序', parentId: 'ds-6', level: 2, chapter: '第6章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'ds-6-5', subject: 'data-structures', label: '排序算法比较', parentId: 'ds-6', level: 2, chapter: '第6章', difficulty: 'hard', prerequisites: ['ds-6-1', 'ds-6-2', 'ds-6-3', 'ds-6-4'], relatedQuestions: [] },
];
