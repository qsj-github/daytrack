/**
 * 知识点关键词映射
 * 每个叶子知识点(level=2)对应一组匹配关键词
 * 用于自动将题目映射到知识点
 */

export interface KnowledgeKeywordEntry {
  nodeId: string;
  label: string;
  subject: string;
  chapter: string;
  /** 匹配关键词（题干/选项中出现即命中） */
  keywords: string[];
  /** 优先匹配关键词（命中则权重更高，用于区分相似知识点） */
  priorityKeywords?: string[];
}

export const KNOWLEDGE_KEYWORDS: KnowledgeKeywordEntry[] = [
  // ==================== 数据结构 ====================
  // 第1章 线性表
  {
    nodeId: 'ds-1-1-1', label: '顺序表', subject: 'wangdao-structures', chapter: '第1章',
    keywords: ['顺序表', '顺序存储', '数组插入', '数组删除', '线性表的顺序'],
  },
  {
    nodeId: 'ds-1-1-2', label: '链表', subject: 'wangdao-structures', chapter: '第1章',
    keywords: ['链表', '单链表', '双链表', '循环链表', '链式存储', '头结点', '头插法', '尾插法', '指针域'],
    priorityKeywords: ['单链表', '双链表', '循环链表'],
  },
  {
    nodeId: 'ds-1-1-3', label: '栈和队列', subject: 'wangdao-structures', chapter: '第1章',
    keywords: ['栈', '队列', '入栈', '出栈', '入队', '出队', '栈顶', '栈底', '队尾', '队头', '先进先出', '后进先出', 'FIFO', 'LIFO'],
    priorityKeywords: ['入栈', '出栈', '入队', '出队'],
  },
  {
    nodeId: 'ds-1-1-4', label: '数组和特殊矩阵', subject: 'wangdao-structures', chapter: '第1章',
    keywords: ['数组', '矩阵', '对称矩阵', '三角矩阵', '三对角矩阵', '稀疏矩阵', '压缩存储', '行优先', '列优先'],
    priorityKeywords: ['对称矩阵', '三角矩阵', '稀疏矩阵', '压缩存储'],
  },

  // 第2章 栈和队列应用
  {
    nodeId: 'ds-2-1', label: '栈的应用', subject: 'wangdao-structures', chapter: '第2章',
    keywords: ['括号匹配', '表达式求值', '后缀表达式', '前缀表达式', '中缀转后缀', '递归'],
    priorityKeywords: ['括号匹配', '后缀表达式', '中缀转后缀'],
  },
  {
    nodeId: 'ds-2-2', label: '队列的应用', subject: 'wangdao-structures', chapter: '第2章',
    keywords: ['队列应用', '层次遍历', 'BFS', '缓冲区', '打印队列'],
    priorityKeywords: ['层次遍历', 'BFS'],
  },
  {
    nodeId: 'ds-2-3', label: '特殊矩阵压缩存储', subject: 'wangdao-structures', chapter: '第2章',
    keywords: ['压缩存储', '下标映射', '地址计算', '矩阵压缩'],
  },

  // 第3章 树与二叉树
  {
    nodeId: 'ds-3-1', label: '二叉树定义与性质', subject: 'wangdao-structures', chapter: '第3章',
    keywords: ['二叉树', '满二叉树', '完全二叉树', '二叉树性质', '度', '叶子结点', 'n0', 'n2', '结点数'],
    priorityKeywords: ['满二叉树', '完全二叉树'],
  },
  {
    nodeId: 'ds-3-2', label: '二叉树遍历', subject: 'wangdao-structures', chapter: '第3章',
    keywords: ['先序遍历', '中序遍历', '后序遍历', '层序遍历', '前序', '先根', '中根', '后根', '遍历序列', '二叉树遍历'],
    priorityKeywords: ['先序遍历', '中序遍历', '后序遍历', '层序遍历'],
  },
  {
    nodeId: 'ds-3-3', label: '二叉排序树', subject: 'wangdao-structures', chapter: '第3章',
    keywords: ['二叉排序树', '二叉搜索树', 'BST', '查找效率'],
    priorityKeywords: ['二叉排序树', 'BST'],
  },
  {
    nodeId: 'ds-3-4', label: '平衡二叉树', subject: 'wangdao-structures', chapter: '第3章',
    keywords: ['平衡二叉树', 'AVL', '平衡因子', '旋转', 'LL旋转', 'RR旋转', 'LR旋转', 'RL旋转', '失衡'],
    priorityKeywords: ['平衡二叉树', 'AVL', '平衡因子', '旋转'],
  },
  {
    nodeId: 'ds-3-5', label: '哈夫曼树', subject: 'wangdao-structures', chapter: '第3章',
    keywords: ['哈夫曼', 'Huffman', '最优树', '哈夫曼编码', '带权路径长度', 'WPL'],
    priorityKeywords: ['哈夫曼树', '哈夫曼编码', 'Huffman'],
  },

  // 第4章 图
  {
    nodeId: 'ds-4-1', label: '图的存储', subject: 'wangdao-structures', chapter: '第4章',
    keywords: ['邻接矩阵', '邻接表', '十字链表', '邻接多重表', '图的存储'],
    priorityKeywords: ['邻接矩阵', '邻接表'],
  },
  {
    nodeId: 'ds-4-2', label: '图的遍历', subject: 'wangdao-structures', chapter: '第4章',
    keywords: ['深度优先', '广度优先', 'DFS', 'BFS', '图的遍历', '连通图', '连通分量'],
    priorityKeywords: ['DFS', 'BFS', '深度优先', '广度优先'],
  },
  {
    nodeId: 'ds-4-3', label: '最小生成树', subject: 'wangdao-structures', chapter: '第4章',
    keywords: ['最小生成树', 'Prim', 'Kruskal', '普里姆', '克鲁斯卡尔'],
    priorityKeywords: ['最小生成树', 'Prim', 'Kruskal'],
  },
  {
    nodeId: 'ds-4-4', label: '最短路径', subject: 'wangdao-structures', chapter: '第4章',
    keywords: ['最短路径', 'Dijkstra', 'Floyd', '迪杰斯特拉', '弗洛伊德'],
    priorityKeywords: ['Dijkstra', 'Floyd', '最短路径'],
  },
  {
    nodeId: 'ds-4-5', label: '拓扑排序', subject: 'wangdao-structures', chapter: '第4章',
    keywords: ['拓扑排序', 'AOV', '有向无环图', 'DAG', '拓扑序列'],
    priorityKeywords: ['拓扑排序', 'AOV'],
  },
  {
    nodeId: 'ds-4-6', label: '关键路径', subject: 'wangdao-structures', chapter: '第4章',
    keywords: ['关键路径', 'AOE', '关键活动', '最早开始', '最迟开始'],
    priorityKeywords: ['关键路径', 'AOE'],
  },

  // 第5章 查找
  {
    nodeId: 'ds-5-1', label: '顺序查找与折半查找', subject: 'wangdao-structures', chapter: '第5章',
    keywords: ['顺序查找', '折半查找', '二分查找', '分块查找', 'ASL'],
    priorityKeywords: ['折半查找', '二分查找'],
  },
  {
    nodeId: 'ds-5-2', label: 'B树与B+树', subject: 'wangdao-structures', chapter: '第5章',
    keywords: ['B树', 'B+树', 'B-树', 'm阶B树', '多路查找'],
    priorityKeywords: ['B树', 'B+树'],
  },
  {
    nodeId: 'ds-5-3', label: '散列表', subject: 'wangdao-structures', chapter: '第5章',
    keywords: ['散列表', '哈希表', 'Hash', '散列函数', '冲突', '装填因子', '开放定址', '链地址法'],
    priorityKeywords: ['散列表', '哈希表', 'Hash'],
  },

  // 第6章 排序
  {
    nodeId: 'ds-6-1', label: '插入排序', subject: 'wangdao-structures', chapter: '第6章',
    keywords: ['直接插入排序', '插入排序', '折半插入', '希尔排序', 'Shell'],
    priorityKeywords: ['直接插入排序', '希尔排序'],
  },
  {
    nodeId: 'ds-6-2', label: '交换排序', subject: 'wangdao-structures', chapter: '第6章',
    keywords: ['冒泡排序', '快速排序', '交换排序', 'partition', '枢纽'],
    priorityKeywords: ['冒泡排序', '快速排序'],
  },
  {
    nodeId: 'ds-6-3', label: '选择排序', subject: 'wangdao-structures', chapter: '第6章',
    keywords: ['简单选择排序', '选择排序', '堆排序', '大根堆', '小根堆', '最大堆', '最小堆', '堆'],
    priorityKeywords: ['堆排序', '大根堆', '小根堆'],
  },
  {
    nodeId: 'ds-6-4', label: '归并排序与基数排序', subject: 'wangdao-structures', chapter: '第6章',
    keywords: ['归并排序', '基数排序', '桶排序', '二路归并'],
    priorityKeywords: ['归并排序', '基数排序'],
  },
  {
    nodeId: 'ds-6-5', label: '排序算法比较', subject: 'wangdao-structures', chapter: '第6章',
    keywords: ['排序算法比较', '稳定性', '时间复杂度', '空间复杂度', '最好情况', '最坏情况', '平均情况'],
    priorityKeywords: ['稳定性', '排序算法比较'],
  },

  // ==================== 计算机组成原理 ====================
  // 第1章
  {
    nodeId: 'co-1-1-1', label: '计算机发展历程', subject: 'wangdao-organization', chapter: '第1章',
    keywords: ['冯诺依曼', '存储程序', '计算机发展', 'ENIAC'],
    priorityKeywords: ['冯诺依曼', '存储程序'],
  },
  {
    nodeId: 'co-1-1-2', label: '计算机系统层次', subject: 'wangdao-organization', chapter: '第1章',
    keywords: ['虚拟机', '高级语言', '汇编语言', '系统层次', 'ISA', '指令集体系结构'],
  },
  {
    nodeId: 'co-1-1-3', label: '计算机性能指标', subject: 'wangdao-organization', chapter: '第1章',
    keywords: ['CPI', 'MIPS', 'MFLOPS', '主频', '时钟周期', 'CPU执行时间', '吞吐量', '响应时间', '性能指标'],
    priorityKeywords: ['CPI', 'MIPS', 'CPU执行时间'],
  },

  // 第2章
  {
    nodeId: 'co-2-1', label: '数制与编码', subject: 'wangdao-organization', chapter: '第2章',
    keywords: ['进制', '二进制', '十六进制', 'BCD', 'ASCII', '编码', '原码', '反码', '补码', '移码', '海明码', 'CRC', '奇偶校验'],
    priorityKeywords: ['原码', '反码', '补码', '海明码', 'CRC'],
  },
  {
    nodeId: 'co-2-2', label: '定点数表示与运算', subject: 'wangdao-organization', chapter: '第2章',
    keywords: ['定点数', '整数', '溢出', '加减运算', '符号扩展', '补码加减', '无符号数'],
    priorityKeywords: ['定点数', '溢出', '补码加减'],
  },
  {
    nodeId: 'co-2-3', label: '浮点数表示与运算', subject: 'wangdao-organization', chapter: '第2章',
    keywords: ['浮点数', 'IEEE754', '阶码', '尾数', '规格化', '舍入', '上溢', '下溢'],
    priorityKeywords: ['浮点数', 'IEEE754', '阶码', '尾数'],
  },
  {
    nodeId: 'co-2-4', label: '算术逻辑单元', subject: 'wangdao-organization', chapter: '第2章',
    keywords: ['ALU', '算术逻辑单元', '加法器', '进位', '先行进位', 'CLA', '串行进位'],
    priorityKeywords: ['ALU', '加法器', '先行进位'],
  },

  // 第3章
  {
    nodeId: 'co-3-1', label: '存储器层次结构', subject: 'wangdao-organization', chapter: '第3章',
    keywords: ['存储器层次', '主存', '辅存', '高速缓存', 'SRAM', 'DRAM', 'ROM'],
    priorityKeywords: ['SRAM', 'DRAM'],
  },
  {
    nodeId: 'co-3-2', label: '主存组织', subject: 'wangdao-organization', chapter: '第3章',
    keywords: ['存储容量', '存储芯片', '字扩展', '位扩展', '交叉编址', '多体并行', '双端口RAM'],
    priorityKeywords: ['字扩展', '位扩展', '交叉编址'],
  },
  {
    nodeId: 'co-3-3', label: 'Cache', subject: 'wangdao-organization', chapter: '第3章',
    keywords: ['Cache', '缓存', '命中率', '替换算法', 'LRU', 'FIFO', '随机替换', '直接映射', '组相联', '全相联', '写回', '写直达', '一致性'],
    priorityKeywords: ['Cache', '命中率', '直接映射', '组相联', 'LRU'],
  },
  {
    nodeId: 'co-3-4', label: '虚拟存储器', subject: 'wangdao-organization', chapter: '第3章',
    keywords: ['虚拟存储', '页式存储', '段式存储', '段页式', '页表', 'TLB', '快表', '缺页', '页面置换', '地址转换'],
    priorityKeywords: ['虚拟存储', '页式存储', 'TLB', '快表', '缺页'],
  },

  // 第4章
  {
    nodeId: 'co-4-1', label: '指令格式', subject: 'wangdao-organization', chapter: '第4章',
    keywords: ['指令格式', '操作码', '地址码', '定长指令', '变长指令', '指令字长', '零地址', '一地址', '二地址'],
    priorityKeywords: ['指令格式', '操作码', '地址码'],
  },
  {
    nodeId: 'co-4-2', label: '指令寻址方式', subject: 'wangdao-organization', chapter: '第4章',
    keywords: ['寻址', '立即寻址', '直接寻址', '间接寻址', '寄存器寻址', '基址', '变址', '相对寻址', 'PC', '有效地址'],
    priorityKeywords: ['寻址方式', '立即寻址', '直接寻址', '基址', '变址'],
  },
  {
    nodeId: 'co-4-3', label: 'CISC与RISC', subject: 'wangdao-organization', chapter: '第4章',
    keywords: ['CISC', 'RISC', '复杂指令', '精简指令'],
    priorityKeywords: ['CISC', 'RISC'],
  },

  // 第5章
  {
    nodeId: 'co-5-1', label: 'CPU功能与结构', subject: 'wangdao-organization', chapter: '第5章',
    keywords: ['CPU', '运算器', '控制器', '寄存器', '通用寄存器', '专用寄存器', 'PSW', 'IR', 'MAR', 'MDR'],
    priorityKeywords: ['CPU', '运算器', '控制器'],
  },
  {
    nodeId: 'co-5-2', label: '指令执行过程', subject: 'wangdao-organization', chapter: '第5章',
    keywords: ['取指', '译码', '执行', '中断', '指令周期', '机器周期', '时钟周期', '取指周期', '执行周期'],
    priorityKeywords: ['指令周期', '取指', '译码'],
  },
  {
    nodeId: 'co-5-3', label: '数据通路', subject: 'wangdao-organization', chapter: '第5章',
    keywords: ['数据通路', '总线', '内部总线', '专用数据通路'],
    priorityKeywords: ['数据通路'],
  },
  {
    nodeId: 'co-5-4', label: '控制器', subject: 'wangdao-organization', chapter: '第5章',
    keywords: ['微程序', '硬布线', '微指令', '微操作', '控制存储器', 'CM', '水平型', '垂直型', '微命令'],
    priorityKeywords: ['微程序', '硬布线', '微指令'],
  },
  {
    nodeId: 'co-5-5', label: '流水线技术', subject: 'wangdao-organization', chapter: '第5章',
    keywords: ['流水线', '流水线冲突', '数据冒险', '控制冒险', '结构冒险', '吞吐率', '加速比', '流水段'],
    priorityKeywords: ['流水线', '流水线冲突', '数据冒险'],
  },

  // 第6章
  {
    nodeId: 'co-6-1', label: '总线概述', subject: 'wangdao-organization', chapter: '第6章',
    keywords: ['总线', '系统总线', '数据总线', '地址总线', '控制总线', '总线带宽', '总线复用'],
    priorityKeywords: ['总线', '系统总线'],
  },
  {
    nodeId: 'co-6-2', label: '总线仲裁', subject: 'wangdao-organization', chapter: '第6章',
    keywords: ['总线仲裁', '集中仲裁', '分布仲裁', '链式查询', '计数器定时', '独立请求'],
    priorityKeywords: ['总线仲裁'],
  },
  {
    nodeId: 'co-6-3', label: '总线操作和定时', subject: 'wangdao-organization', chapter: '第6章',
    keywords: ['同步总线', '异步总线', '半同步', '总线定时', '握手'],
    priorityKeywords: ['同步总线', '异步总线'],
  },

  // 第7章
  {
    nodeId: 'co-7-1', label: 'I/O接口', subject: 'wangdao-organization', chapter: '第7章',
    keywords: ['I/O接口', '端口', '编址', '统一编址', '独立编址', 'I/O端口'],
    priorityKeywords: ['I/O接口', 'I/O端口'],
  },
  {
    nodeId: 'co-7-2', label: 'I/O方式', subject: 'wangdao-organization', chapter: '第7章',
    keywords: ['程序查询', '中断', 'DMA', '通道', '中断请求', '中断响应', '中断向量', '中断屏蔽', 'DMA控制器'],
    priorityKeywords: ['中断', 'DMA', '通道', '中断向量'],
  },

  // ==================== 计算机网络 ====================
  // 第1章
  {
    nodeId: 'cn-1-1-1', label: 'OSI参考模型', subject: 'wangdao-network', chapter: '第1章',
    keywords: ['OSI', '七层', '开放系统互连', '应用层', '表示层', '会话层', '传输层', '网络层', '数据链路层', '物理层'],
    priorityKeywords: ['OSI'],
  },
  {
    nodeId: 'cn-1-1-2', label: 'TCP/IP模型', subject: 'wangdao-network', chapter: '第1章',
    keywords: ['TCP/IP', '四层', '网络接口层', '网际层'],
    priorityKeywords: ['TCP/IP模型'],
  },
  {
    nodeId: 'cn-1-1-3', label: '五层参考模型', subject: 'wangdao-network', chapter: '第1章',
    keywords: ['五层模型', '五层参考模型'],
  },

  // 第2章
  {
    nodeId: 'cn-2-1', label: '通信基础', subject: 'wangdao-network', chapter: '第2章',
    keywords: ['波特率', '比特率', '带宽', '奈奎斯特', '香农', '信噪比', '调制', '编码', '曼彻斯特', '差分曼彻斯特', 'NRZ', '采样', '量化'],
    priorityKeywords: ['波特率', '比特率', '奈奎斯特', '香农', '曼彻斯特'],
  },
  {
    nodeId: 'cn-2-2', label: '传输介质', subject: 'wangdao-network', chapter: '第2章',
    keywords: ['双绞线', '同轴电缆', '光纤', '无线传输', '传输介质'],
  },
  {
    nodeId: 'cn-2-3', label: '物理层设备', subject: 'wangdao-network', chapter: '第2章',
    keywords: ['中继器', '集线器', 'Hub', '物理层设备'],
    priorityKeywords: ['中继器', '集线器'],
  },

  // 第3章
  {
    nodeId: 'cn-3-1', label: '组帧', subject: 'wangdao-network', chapter: '第3章',
    keywords: ['组帧', '帧定界', '字符填充', '零比特填充', '帧检验'],
    priorityKeywords: ['组帧', '帧定界'],
  },
  {
    nodeId: 'cn-3-2', label: '差错控制', subject: 'wangdao-network', chapter: '第3章',
    keywords: ['差错控制', 'CRC', '海明码', '奇偶校验', '纠错', '检错', 'FCS'],
    priorityKeywords: ['CRC', '海明码'],
  },
  {
    nodeId: 'cn-3-3', label: '流量控制', subject: 'wangdao-network', chapter: '第3章',
    keywords: ['流量控制', '滑动窗口', '停止等待', '后退N帧', '选择重传', 'GBN', 'SR', '窗口大小'],
    priorityKeywords: ['滑动窗口', '停止等待', '后退N帧', '选择重传'],
  },
  {
    nodeId: 'cn-3-4', label: '可靠传输', subject: 'wangdao-network', chapter: '第3章',
    keywords: ['可靠传输', '确认', 'ACK', 'NAK', '超时', '序号', '滑动窗口协议'],
  },
  {
    nodeId: 'cn-3-5', label: '介质访问控制', subject: 'wangdao-network', chapter: '第3章',
    keywords: ['CSMA', 'CSMA/CD', 'CSMA/CA', 'ALOHA', '令牌', '信道划分', 'TDMA', 'FDMA', 'CDMA', '介质访问'],
    priorityKeywords: ['CSMA/CD', 'CSMA/CA', 'ALOHA'],
  },
  {
    nodeId: 'cn-3-6', label: '局域网', subject: 'wangdao-network', chapter: '第3章',
    keywords: ['以太网', 'IEEE802.3', 'IEEE802.11', 'MAC地址', 'VLAN', '无线局域网', 'WLAN', '局域网'],
    priorityKeywords: ['以太网', 'MAC地址', 'VLAN'],
  },
  {
    nodeId: 'cn-3-7', label: '广域网', subject: 'wangdao-network', chapter: '第3章',
    keywords: ['PPP', 'HDLC', '广域网', '点对点'],
    priorityKeywords: ['PPP', 'HDLC'],
  },
  {
    nodeId: 'cn-3-8', label: '数据链路层设备', subject: 'wangdao-network', chapter: '第3章',
    keywords: ['网桥', '交换机', '以太网交换机', '冲突域', '广播域'],
    priorityKeywords: ['网桥', '交换机'],
  },

  // 第4章
  {
    nodeId: 'cn-4-1', label: '路由算法', subject: 'wangdao-network', chapter: '第4章',
    keywords: ['路由算法', '距离向量', '链路状态', 'RIP', 'OSPF', 'BGP', '路由表', '路由选择'],
    priorityKeywords: ['RIP', 'OSPF', 'BGP', '距离向量', '链路状态'],
  },
  {
    nodeId: 'cn-4-2', label: 'IPv4', subject: 'wangdao-network', chapter: '第4章',
    keywords: ['IP地址', 'IPv4', 'A类', 'B类', 'C类', 'D类', 'E类', '子网掩码', '默认网关', 'TTL', '分片', '首部校验'],
    priorityKeywords: ['IP地址', '子网掩码', 'IPv4'],
  },
  {
    nodeId: 'cn-4-3', label: 'IPv6', subject: 'wangdao-network', chapter: '第4章',
    keywords: ['IPv6', '128位', '冒号十六进制'],
    priorityKeywords: ['IPv6'],
  },
  {
    nodeId: 'cn-4-4', label: 'ICMP与IGMP', subject: 'wangdao-network', chapter: '第4章',
    keywords: ['ICMP', 'IGMP', '差错报文', '询问报文', 'ping', 'traceroute'],
    priorityKeywords: ['ICMP'],
  },
  {
    nodeId: 'cn-4-5', label: 'ARP', subject: 'wangdao-network', chapter: '第4章',
    keywords: ['ARP', '地址解析', 'MAC地址', 'IP地址映射', 'ARP请求', 'ARP响应'],
    priorityKeywords: ['ARP'],
  },
  {
    nodeId: 'cn-4-6', label: 'NAT', subject: 'wangdao-network', chapter: '第4章',
    keywords: ['NAT', '网络地址转换', '私有地址', '公网地址'],
    priorityKeywords: ['NAT'],
  },
  {
    nodeId: 'cn-4-7', label: '子网划分与路由聚合', subject: 'wangdao-network', chapter: '第4章',
    keywords: ['子网划分', 'CIDR', '路由聚合', '超网', '无分类编址', '前缀'],
    priorityKeywords: ['子网划分', 'CIDR', '路由聚合'],
  },

  // 第5章
  {
    nodeId: 'cn-5-1', label: 'UDP', subject: 'wangdao-network', chapter: '第5章',
    keywords: ['UDP', '用户数据报', '无连接'],
    priorityKeywords: ['UDP'],
  },
  {
    nodeId: 'cn-5-2', label: 'TCP报文段', subject: 'wangdao-network', chapter: '第5章',
    keywords: ['TCP报文段', 'TCP首部', '序号', '确认号', 'SYN', 'FIN', 'ACK', 'RST', '窗口大小'],
    priorityKeywords: ['TCP报文段', 'SYN', 'FIN'],
  },
  {
    nodeId: 'cn-5-3', label: 'TCP连接管理', subject: 'wangdao-network', chapter: '第5章',
    keywords: ['三次握手', '四次挥手', '连接建立', '连接释放', 'SYN_SENT', 'ESTABLISHED', 'FIN_WAIT', 'CLOSE_WAIT', 'TIME_WAIT'],
    priorityKeywords: ['三次握手', '四次挥手', 'TCP连接'],
  },
  {
    nodeId: 'cn-5-4', label: 'TCP可靠传输', subject: 'wangdao-network', chapter: '第5章',
    keywords: ['可靠传输', '超时重传', '快速重传', '冗余ACK', 'SACK'],
    priorityKeywords: ['超时重传', '快速重传'],
  },
  {
    nodeId: 'cn-5-5', label: 'TCP流量控制', subject: 'wangdao-network', chapter: '第5章',
    keywords: ['流量控制', '滑动窗口', '接收窗口', 'rwnd', '零窗口'],
    priorityKeywords: ['流量控制', '滑动窗口'],
  },
  {
    nodeId: 'cn-5-6', label: 'TCP拥塞控制', subject: 'wangdao-network', chapter: '第5章',
    keywords: ['拥塞控制', '慢开始', '拥塞避免', '快重传', '快恢复', 'ssthresh', 'cwnd', 'AIMD'],
    priorityKeywords: ['拥塞控制', '慢开始', '拥塞避免', '快重传', '快恢复'],
  },

  // 第6章
  {
    nodeId: 'cn-6-1', label: 'DNS', subject: 'wangdao-network', chapter: '第6章',
    keywords: ['DNS', '域名系统', '域名解析', '递归查询', '迭代查询', '域名服务器'],
    priorityKeywords: ['DNS', '域名解析'],
  },
  {
    nodeId: 'cn-6-2', label: 'HTTP', subject: 'wangdao-network', chapter: '第6章',
    keywords: ['HTTP', 'HTTPS', 'URL', 'Cookie', 'Session', 'GET', 'POST', 'Web', '浏览器'],
    priorityKeywords: ['HTTP', 'HTTPS'],
  },
  {
    nodeId: 'cn-6-3', label: 'FTP', subject: 'wangdao-network', chapter: '第6章',
    keywords: ['FTP', '文件传输', '控制连接', '数据连接'],
    priorityKeywords: ['FTP'],
  },
  {
    nodeId: 'cn-6-4', label: 'SMTP与POP3', subject: 'wangdao-network', chapter: '第6章',
    keywords: ['SMTP', 'POP3', 'IMAP', '电子邮件', '邮件'],
    priorityKeywords: ['SMTP', 'POP3'],
  },

  // ==================== 操作系统 ====================
  // 第1章
  {
    nodeId: 'os-1-1-1', label: '操作系统定义与功能', subject: 'wangdao-os', chapter: '第1章',
    keywords: ['操作系统', '系统调用', '用户态', '核心态', '管态', '目态'],
    priorityKeywords: ['系统调用', '用户态', '核心态'],
  },
  {
    nodeId: 'os-1-1-2', label: '操作系统发展历程', subject: 'wangdao-os', chapter: '第1章',
    keywords: ['批处理', '分时', '实时', '多道程序', '操作系统发展'],
  },
  {
    nodeId: 'os-1-1-3', label: '操作系统运行环境', subject: 'wangdao-os', chapter: '第1章',
    keywords: ['中断', '异常', '中断处理', '中断向量', '中断屏蔽', '内核'],
    priorityKeywords: ['中断', '异常'],
  },
  {
    nodeId: 'os-1-1-4', label: '操作系统结构', subject: 'wangdao-os', chapter: '第1章',
    keywords: ['微内核', '宏内核', '模块化', '操作系统结构'],
  },

  // 第2章
  {
    nodeId: 'os-2-1', label: '进程与线程', subject: 'wangdao-os', chapter: '第2章',
    keywords: ['进程', '线程', '进程控制块', 'PCB', '进程状态', '就绪', '运行', '阻塞', '挂起', '协程', '用户级线程', '内核级线程'],
    priorityKeywords: ['进程', '线程', 'PCB', '进程状态'],
  },
  {
    nodeId: 'os-2-2', label: '处理机调度', subject: 'wangdao-os', chapter: '第2章',
    keywords: ['调度', '进程调度', 'FCFS', 'SJF', '时间片轮转', '优先级调度', '多级反馈队列', '高响应比', '调度算法'],
    priorityKeywords: ['FCFS', 'SJF', '时间片轮转', '多级反馈队列'],
  },
  {
    nodeId: 'os-2-3', label: '进程同步', subject: 'wangdao-os', chapter: '第2章',
    keywords: ['互斥', '同步', '信号量', 'PV操作', '管程', '临界区', '死锁', '生产者消费者', '读者写者', '哲学家就餐', 'semaphore'],
    priorityKeywords: ['信号量', 'PV操作', '管程', '临界区'],
  },
  {
    nodeId: 'os-2-4', label: '死锁', subject: 'wangdao-os', chapter: '第2章',
    keywords: ['死锁', '互斥条件', '请求保持', '不可剥夺', '循环等待', '银行家算法', '安全序列', '死锁预防', '死锁避免', '死锁检测'],
    priorityKeywords: ['死锁', '银行家算法', '安全序列'],
  },

  // 第3章
  {
    nodeId: 'os-3-1', label: '内存管理概念', subject: 'wangdao-os', chapter: '第3章',
    keywords: ['内存管理', '逻辑地址', '物理地址', '地址重定位', '静态重定位', '动态重定位'],
    priorityKeywords: ['逻辑地址', '物理地址', '地址重定位'],
  },
  {
    nodeId: 'os-3-2', label: '连续分配管理', subject: 'wangdao-os', chapter: '第3章',
    keywords: ['连续分配', '固定分区', '动态分区', '首次适应', '最佳适应', '最坏适应', '伙伴系统', '内部碎片', '外部碎片'],
    priorityKeywords: ['首次适应', '最佳适应', '最坏适应'],
  },
  {
    nodeId: 'os-3-3', label: '非连续分配管理', subject: 'wangdao-os', chapter: '第3章',
    keywords: ['页式存储', '段式存储', '段页式', '页表', '段表', '快表', 'TLB', '多级页表'],
    priorityKeywords: ['页式存储', '段式存储', '段页式', '页表'],
  },
  {
    nodeId: 'os-3-4', label: '虚拟内存管理', subject: 'wangdao-os', chapter: '第3章',
    keywords: ['虚拟内存', '请求调页', '页面置换', '缺页率', '工作集', '驻留集'],
    priorityKeywords: ['虚拟内存', '请求调页', '缺页率'],
  },
  {
    nodeId: 'os-3-5', label: '页面置换算法', subject: 'wangdao-os', chapter: '第3章',
    keywords: ['OPT', 'FIFO', 'LRU', 'CLOCK', '改进CLOCK', '最佳置换', '先进先出', '最近最少使用', '时钟置换', 'Belady'],
    priorityKeywords: ['OPT', 'LRU', 'FIFO', 'CLOCK', 'Belady'],
  },

  // 第4章
  {
    nodeId: 'os-4-1', label: '文件系统基础', subject: 'wangdao-os', chapter: '第4章',
    keywords: ['文件', '文件系统', 'FCB', '目录项', '文件目录', '索引结点', 'inode'],
    priorityKeywords: ['文件系统', 'FCB', 'inode'],
  },
  {
    nodeId: 'os-4-2', label: '目录结构', subject: 'wangdao-os', chapter: '第4章',
    keywords: ['目录结构', '单级目录', '两级目录', '树形目录', '无环图目录'],
  },
  {
    nodeId: 'os-4-3', label: '文件系统实现', subject: 'wangdao-os', chapter: '第4章',
    keywords: ['文件分配', '连续分配', '链接分配', '索引分配', 'FAT', '混合索引', '文件存储'],
    priorityKeywords: ['连续分配', '链接分配', '索引分配', 'FAT'],
  },
  {
    nodeId: 'os-4-4', label: '磁盘组织与管理', subject: 'wangdao-os', chapter: '第4章',
    keywords: ['磁盘', '磁道', '扇区', '柱面', '磁盘调度', 'SCAN', 'C-SCAN', 'SSTF', 'FCFS', '旋转延迟', '寻道时间'],
    priorityKeywords: ['磁盘调度', 'SCAN', 'SSTF'],
  },

  // 第5章
  {
    nodeId: 'os-5-1', label: 'I/O管理概述', subject: 'wangdao-os', chapter: '第5章',
    keywords: ['I/O管理', 'I/O设备', '设备控制器', 'I/O软件层次'],
  },
  {
    nodeId: 'os-5-2', label: 'I/O核心子系统', subject: 'wangdao-os', chapter: '第5章',
    keywords: ['SPOOLing', '假脱机', '设备分配', '缓冲区', '单缓冲', '双缓冲', '缓冲池'],
    priorityKeywords: ['SPOOLing', '缓冲区'],
  },
  {
    nodeId: 'os-5-3', label: '磁盘与高速缓存', subject: 'wangdao-os', chapter: '第5章',
    keywords: ['磁盘高速缓存', 'RAID', '独立磁盘冗余阵列'],
    priorityKeywords: ['RAID'],
  },
];
