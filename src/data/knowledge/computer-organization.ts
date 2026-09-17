import type { KnowledgeNode } from '../../types';

/**
 * 计算机组成原理知识图谱
 * 基于王道计算机组成原理章节结构（2026-09 细化：补齐乘除运算/辅存/机器级代码/
 * 异常中断/多处理器/DMA与通道等小节级节点）
 */
export const computerOrgTree: KnowledgeNode[] = [
  { id: 'co-1', subject: 'computer-organization', label: '计算机组成原理', parentId: null, level: 0, difficulty: 'medium', prerequisites: [], relatedQuestions: [] },

  // 第1章 计算机系统概述
  { id: 'co-1-1', subject: 'computer-organization', label: '计算机系统概述', parentId: 'co-1', level: 1, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'co-1-1-1', subject: 'computer-organization', label: '计算机发展历程', parentId: 'co-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'co-1-1-2', subject: 'computer-organization', label: '计算机系统层次', parentId: 'co-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'co-1-1-3', subject: 'computer-organization', label: '计算机性能指标', parentId: 'co-1-1', level: 2, chapter: '第1章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },

  // 第2章 数据的表示和运算
  { id: 'co-2', subject: 'computer-organization', label: '数据的表示和运算', parentId: 'co-1', level: 1, chapter: '第2章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'co-2-1', subject: 'computer-organization', label: '数制与编码', parentId: 'co-2', level: 2, chapter: '第2章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'co-2-2', subject: 'computer-organization', label: '定点数表示与运算', parentId: 'co-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['co-2-1'], relatedQuestions: [] },
  { id: 'co-2-3', subject: 'computer-organization', label: '浮点数表示与运算', parentId: 'co-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['co-2-2'], relatedQuestions: [] },
  { id: 'co-2-4', subject: 'computer-organization', label: '算术逻辑单元', parentId: 'co-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['co-2-2'], relatedQuestions: [] },
  { id: 'co-2-5', subject: 'computer-organization', label: '定点数乘除运算', parentId: 'co-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['co-2-2'], relatedQuestions: [] },

  // 第3章 存储系统
  { id: 'co-3', subject: 'computer-organization', label: '存储系统', parentId: 'co-1', level: 1, chapter: '第3章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'co-3-1', subject: 'computer-organization', label: '存储器层次结构', parentId: 'co-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'co-3-2', subject: 'computer-organization', label: '主存组织', parentId: 'co-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['co-3-1'], relatedQuestions: [] },
  { id: 'co-3-3', subject: 'computer-organization', label: 'Cache', parentId: 'co-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['co-3-2'], relatedQuestions: [] },
  { id: 'co-3-4', subject: 'computer-organization', label: '虚拟存储器', parentId: 'co-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['co-3-3'], relatedQuestions: [] },
  { id: 'co-3-5', subject: 'computer-organization', label: '辅助存储器', parentId: 'co-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['co-3-1'], relatedQuestions: [] },

  // 第4章 指令系统
  { id: 'co-4', subject: 'computer-organization', label: '指令系统', parentId: 'co-1', level: 1, chapter: '第4章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'co-4-1', subject: 'computer-organization', label: '指令格式', parentId: 'co-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'co-4-2', subject: 'computer-organization', label: '指令寻址方式', parentId: 'co-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['co-4-1'], relatedQuestions: [] },
  { id: 'co-4-3', subject: 'computer-organization', label: 'CISC与RISC', parentId: 'co-4', level: 2, chapter: '第4章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'co-4-4', subject: 'computer-organization', label: '程序的机器级代码表示', parentId: 'co-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['co-4-1'], relatedQuestions: [] },

  // 第5章 中央处理器
  { id: 'co-5', subject: 'computer-organization', label: '中央处理器', parentId: 'co-1', level: 1, chapter: '第5章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'co-5-1', subject: 'computer-organization', label: 'CPU功能与结构', parentId: 'co-5', level: 2, chapter: '第5章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'co-5-2', subject: 'computer-organization', label: '指令执行过程', parentId: 'co-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['co-5-1'], relatedQuestions: [] },
  { id: 'co-5-3', subject: 'computer-organization', label: '数据通路', parentId: 'co-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['co-5-2'], relatedQuestions: [] },
  { id: 'co-5-4', subject: 'computer-organization', label: '控制器', parentId: 'co-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['co-5-3'], relatedQuestions: [] },
  { id: 'co-5-5', subject: 'computer-organization', label: '流水线技术', parentId: 'co-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['co-5-2'], relatedQuestions: [] },
  { id: 'co-5-6', subject: 'computer-organization', label: '异常和中断机制', parentId: 'co-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['co-5-2'], relatedQuestions: [] },
  { id: 'co-5-7', subject: 'computer-organization', label: '多处理器基本概念', parentId: 'co-5', level: 2, chapter: '第5章', difficulty: 'medium', prerequisites: ['co-5-1'], relatedQuestions: [] },

  // 第6章 总线
  { id: 'co-6', subject: 'computer-organization', label: '总线', parentId: 'co-1', level: 1, chapter: '第6章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'co-6-1', subject: 'computer-organization', label: '总线概述', parentId: 'co-6', level: 2, chapter: '第6章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'co-6-2', subject: 'computer-organization', label: '总线仲裁', parentId: 'co-6', level: 2, chapter: '第6章', difficulty: 'medium', prerequisites: ['co-6-1'], relatedQuestions: [] },
  { id: 'co-6-3', subject: 'computer-organization', label: '总线操作和定时', parentId: 'co-6', level: 2, chapter: '第6章', difficulty: 'medium', prerequisites: ['co-6-1'], relatedQuestions: [] },

  // 第7章 输入输出系统
  { id: 'co-7', subject: 'computer-organization', label: '输入输出系统', parentId: 'co-1', level: 1, chapter: '第7章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'co-7-1', subject: 'computer-organization', label: 'I/O接口', parentId: 'co-7', level: 2, chapter: '第7章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'co-7-2', subject: 'computer-organization', label: 'I/O方式', parentId: 'co-7', level: 2, chapter: '第7章', difficulty: 'hard', prerequisites: ['co-7-1'], relatedQuestions: [] },
  { id: 'co-7-3', subject: 'computer-organization', label: 'DMA与通道方式', parentId: 'co-7', level: 2, chapter: '第7章', difficulty: 'hard', prerequisites: ['co-7-2'], relatedQuestions: [] },
];
