import type { KnowledgeNode } from '../../types';

/**
 * 操作系统知识图谱
 * 基于王道操作系统章节结构
 */
export const osTree: KnowledgeNode[] = [
  { id: 'os-1', subject: 'operating-system', label: '操作系统', parentId: null, level: 0, difficulty: 'medium', prerequisites: [], relatedQuestions: [] },

  // 第1章 操作系统概述
  { id: 'os-1-1', subject: 'operating-system', label: '操作系统概述', parentId: 'os-1', level: 1, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'os-1-1-1', subject: 'operating-system', label: '操作系统定义与功能', parentId: 'os-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'os-1-1-2', subject: 'operating-system', label: '操作系统发展历程', parentId: 'os-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'os-1-1-3', subject: 'operating-system', label: '操作系统运行环境', parentId: 'os-1-1', level: 2, chapter: '第1章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'os-1-1-4', subject: 'operating-system', label: '操作系统结构', parentId: 'os-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },

  // 第2章 进程管理
  { id: 'os-2', subject: 'operating-system', label: '进程管理', parentId: 'os-1', level: 1, chapter: '第2章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'os-2-1', subject: 'operating-system', label: '进程与线程', parentId: 'os-2', level: 2, chapter: '第2章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'os-2-2', subject: 'operating-system', label: '处理机调度', parentId: 'os-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['os-2-1'], relatedQuestions: [] },
  { id: 'os-2-3', subject: 'operating-system', label: '进程同步', parentId: 'os-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['os-2-1'], relatedQuestions: [] },
  { id: 'os-2-4', subject: 'operating-system', label: '死锁', parentId: 'os-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['os-2-3'], relatedQuestions: [] },

  // 第3章 内存管理
  { id: 'os-3', subject: 'operating-system', label: '内存管理', parentId: 'os-1', level: 1, chapter: '第3章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'os-3-1', subject: 'operating-system', label: '内存管理概念', parentId: 'os-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'os-3-2', subject: 'operating-system', label: '连续分配管理', parentId: 'os-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['os-3-1'], relatedQuestions: [] },
  { id: 'os-3-3', subject: 'operating-system', label: '非连续分配管理', parentId: 'os-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['os-3-2'], relatedQuestions: [] },
  { id: 'os-3-4', subject: 'operating-system', label: '虚拟内存管理', parentId: 'os-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['os-3-3'], relatedQuestions: [] },
  { id: 'os-3-5', subject: 'operating-system', label: '页面置换算法', parentId: 'os-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['os-3-4'], relatedQuestions: [] },

  // 第4章 文件管理
  { id: 'os-4', subject: 'operating-system', label: '文件管理', parentId: 'os-1', level: 1, chapter: '第4章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'os-4-1', subject: 'operating-system', label: '文件系统基础', parentId: 'os-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'os-4-2', subject: 'operating-system', label: '目录结构', parentId: 'os-4', level: 2, chapter: '第4章', difficulty: 'easy', prerequisites: ['os-4-1'], relatedQuestions: [] },
  { id: 'os-4-3', subject: 'operating-system', label: '文件系统实现', parentId: 'os-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['os-4-1'], relatedQuestions: [] },
  { id: 'os-4-4', subject: 'operating-system', label: '磁盘组织与管理', parentId: 'os-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['os-4-3'], relatedQuestions: [] },

  // 第5章 I/O管理
  { id: 'os-5', subject: 'operating-system', label: 'I/O管理', parentId: 'os-1', level: 1, chapter: '第5章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'os-5-1', subject: 'operating-system', label: 'I/O管理概述', parentId: 'os-5', level: 2, chapter: '第5章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'os-5-2', subject: 'operating-system', label: 'I/O核心子系统', parentId: 'os-5', level: 2, chapter: '第5章', difficulty: 'medium', prerequisites: ['os-5-1'], relatedQuestions: [] },
  { id: 'os-5-3', subject: 'operating-system', label: '磁盘与高速缓存', parentId: 'os-5', level: 2, chapter: '第5章', difficulty: 'medium', prerequisites: ['os-5-2'], relatedQuestions: [] },
];
