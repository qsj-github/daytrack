import type { KnowledgeNode } from '../../types';

/**
 * 计算机网络知识图谱
 * 基于王道计算机网络章节结构（2026-09 细化：补齐性能指标/网络分类/定理/交换方式/
 * 停等GBN-SR/以太网交换机/VLAN/路由协议细分/SDN/组播/端口/应用模型等小节级节点）
 */
export const computerNetworkTree: KnowledgeNode[] = [
  { id: 'cn-1', subject: 'computer-network', label: '计算机网络', parentId: null, level: 0, difficulty: 'medium', prerequisites: [], relatedQuestions: [] },

  // 第1章 计算机网络体系结构
  { id: 'cn-1-1', subject: 'computer-network', label: '网络体系结构', parentId: 'cn-1', level: 1, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-1-1-1', subject: 'computer-network', label: 'OSI参考模型', parentId: 'cn-1-1', level: 2, chapter: '第1章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-1-1-2', subject: 'computer-network', label: 'TCP/IP模型', parentId: 'cn-1-1', level: 2, chapter: '第1章', difficulty: 'medium', prerequisites: ['cn-1-1-1'], relatedQuestions: [] },
  { id: 'cn-1-1-3', subject: 'computer-network', label: '五层参考模型', parentId: 'cn-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-1-1-4', subject: 'computer-network', label: '网络性能指标', parentId: 'cn-1-1', level: 2, chapter: '第1章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-1-1-5', subject: 'computer-network', label: '网络的组成与分类', parentId: 'cn-1-1', level: 2, chapter: '第1章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },

  // 第2章 物理层
  { id: 'cn-2', subject: 'computer-network', label: '物理层', parentId: 'cn-1', level: 1, chapter: '第2章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-2-1', subject: 'computer-network', label: '通信基础', parentId: 'cn-2', level: 2, chapter: '第2章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-2-2', subject: 'computer-network', label: '传输介质', parentId: 'cn-2', level: 2, chapter: '第2章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-2-3', subject: 'computer-network', label: '物理层设备', parentId: 'cn-2', level: 2, chapter: '第2章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-2-4', subject: 'computer-network', label: '奈奎斯特与香农定理', parentId: 'cn-2', level: 2, chapter: '第2章', difficulty: 'hard', prerequisites: ['cn-2-1'], relatedQuestions: [] },
  { id: 'cn-2-5', subject: 'computer-network', label: '交换方式', parentId: 'cn-2', level: 2, chapter: '第2章', difficulty: 'medium', prerequisites: ['cn-2-1'], relatedQuestions: [] },

  // 第3章 数据链路层
  { id: 'cn-3', subject: 'computer-network', label: '数据链路层', parentId: 'cn-1', level: 1, chapter: '第3章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-3-1', subject: 'computer-network', label: '组帧', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-3-2', subject: 'computer-network', label: '差错控制', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['cn-3-1'], relatedQuestions: [] },
  { id: 'cn-3-3', subject: 'computer-network', label: '流量控制', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['cn-3-1'], relatedQuestions: [] },
  { id: 'cn-3-4', subject: 'computer-network', label: '可靠传输', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['cn-3-3'], relatedQuestions: [] },
  { id: 'cn-3-5', subject: 'computer-network', label: '介质访问控制', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-3-6', subject: 'computer-network', label: '局域网', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['cn-3-5'], relatedQuestions: [] },
  { id: 'cn-3-7', subject: 'computer-network', label: '广域网', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['cn-3-5'], relatedQuestions: [] },
  { id: 'cn-3-8', subject: 'computer-network', label: '数据链路层设备', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-3-9', subject: 'computer-network', label: '停止-等待协议', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['cn-3-4'], relatedQuestions: [] },
  { id: 'cn-3-10', subject: 'computer-network', label: '后退N帧协议', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['cn-3-9'], relatedQuestions: [] },
  { id: 'cn-3-11', subject: 'computer-network', label: '选择重传协议', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'hard', prerequisites: ['cn-3-9'], relatedQuestions: [] },
  { id: 'cn-3-12', subject: 'computer-network', label: 'VLAN', parentId: 'cn-3', level: 2, chapter: '第3章', difficulty: 'medium', prerequisites: ['cn-3-6'], relatedQuestions: [] },

  // 第4章 网络层
  { id: 'cn-4', subject: 'computer-network', label: '网络层', parentId: 'cn-1', level: 1, chapter: '第4章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-4-1', subject: 'computer-network', label: '路由算法', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-4-2', subject: 'computer-network', label: 'IPv4', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['cn-4-1'], relatedQuestions: [] },
  { id: 'cn-4-3', subject: 'computer-network', label: 'IPv6', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: ['cn-4-2'], relatedQuestions: [] },
  { id: 'cn-4-4', subject: 'computer-network', label: 'ICMP', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: ['cn-4-2'], relatedQuestions: [] },
  { id: 'cn-4-5', subject: 'computer-network', label: 'ARP', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-4-6', subject: 'computer-network', label: 'NAT', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: ['cn-4-2'], relatedQuestions: [] },
  { id: 'cn-4-7', subject: 'computer-network', label: '子网划分与路由聚合', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['cn-4-2'], relatedQuestions: [] },
  { id: 'cn-4-8', subject: 'computer-network', label: 'RIP协议', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: ['cn-4-1'], relatedQuestions: [] },
  { id: 'cn-4-9', subject: 'computer-network', label: 'OSPF协议', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'hard', prerequisites: ['cn-4-1'], relatedQuestions: [] },
  { id: 'cn-4-10', subject: 'computer-network', label: 'BGP协议', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: ['cn-4-1'], relatedQuestions: [] },
  { id: 'cn-4-11', subject: 'computer-network', label: 'SDN', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: ['cn-4-1'], relatedQuestions: [] },
  { id: 'cn-4-12', subject: 'computer-network', label: 'IP组播', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'medium', prerequisites: ['cn-4-2'], relatedQuestions: [] },
  { id: 'cn-4-13', subject: 'computer-network', label: 'DHCP协议', parentId: 'cn-4', level: 2, chapter: '第4章', difficulty: 'easy', prerequisites: ['cn-4-2'], relatedQuestions: [] },

  // 第5章 传输层
  { id: 'cn-5', subject: 'computer-network', label: '传输层', parentId: 'cn-1', level: 1, chapter: '第5章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-5-1', subject: 'computer-network', label: 'UDP', parentId: 'cn-5', level: 2, chapter: '第5章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-5-2', subject: 'computer-network', label: 'TCP报文段', parentId: 'cn-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-5-3', subject: 'computer-network', label: 'TCP连接管理', parentId: 'cn-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['cn-5-2'], relatedQuestions: [] },
  { id: 'cn-5-4', subject: 'computer-network', label: 'TCP可靠传输', parentId: 'cn-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['cn-5-2'], relatedQuestions: [] },
  { id: 'cn-5-5', subject: 'computer-network', label: 'TCP流量控制', parentId: 'cn-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['cn-5-4'], relatedQuestions: [] },
  { id: 'cn-5-6', subject: 'computer-network', label: 'TCP拥塞控制', parentId: 'cn-5', level: 2, chapter: '第5章', difficulty: 'hard', prerequisites: ['cn-5-5'], relatedQuestions: [] },
  { id: 'cn-5-7', subject: 'computer-network', label: '传输层功能与端口', parentId: 'cn-5', level: 2, chapter: '第5章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },

  // 第6章 应用层
  { id: 'cn-6', subject: 'computer-network', label: '应用层', parentId: 'cn-1', level: 1, chapter: '第6章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-6-1', subject: 'computer-network', label: 'DNS', parentId: 'cn-6', level: 2, chapter: '第6章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-6-2', subject: 'computer-network', label: 'HTTP', parentId: 'cn-6', level: 2, chapter: '第6章', difficulty: 'medium', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-6-3', subject: 'computer-network', label: 'FTP', parentId: 'cn-6', level: 2, chapter: '第6章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-6-4', subject: 'computer-network', label: 'SMTP与POP3', parentId: 'cn-6', level: 2, chapter: '第6章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-6-5', subject: 'computer-network', label: '网络应用模型', parentId: 'cn-6', level: 2, chapter: '第6章', difficulty: 'easy', prerequisites: [], relatedQuestions: [] },
  { id: 'cn-6-6', subject: 'computer-network', label: '万维网WWW', parentId: 'cn-6', level: 2, chapter: '第6章', difficulty: 'easy', prerequisites: ['cn-6-2'], relatedQuestions: [] },
];
