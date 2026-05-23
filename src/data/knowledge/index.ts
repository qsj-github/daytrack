import { dataStructuresTree } from './data-structures';
import { computerOrgTree } from './computer-organization';
import { computerNetworkTree } from './computer-network';
import { osTree } from './operating-system';
import type { KnowledgeNode } from '../../types';

/** subjectId → KnowledgeNode[] 映射 */
export const KNOWLEDGE_TREES: Record<string, KnowledgeNode[]> = {
  'wangdao-structures': dataStructuresTree,
  'wangdao-organization': computerOrgTree,
  'wangdao-network': computerNetworkTree,
  'wangdao-os': osTree,
};

/** 科目展示名 */
export const SUBJECT_LABELS: Record<string, string> = {
  'wangdao-structures': '数据结构',
  'wangdao-organization': '计算机组成原理',
  'wangdao-network': '计算机网络',
  'wangdao-os': '操作系统',
};
