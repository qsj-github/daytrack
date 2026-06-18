import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const DATA_DIR = join(ROOT, 'src/data/questions');

const KNOWLEDGE_TAGS = {
  '1.1': {
    name: '操作系统的基本概念',
    tags: [
      { id: 'os-1.1-concept', label: '操作系统的概念', keywords: ['操作系统', 'OS', '资源管理', '中介'] },
      { id: 'os-1.1-function', label: '操作系统的功能和目标', keywords: ['处理机管理', '存储器管理', '设备管理', '文件管理', '用户接口'] },
      { id: 'os-1.1-feature', label: '操作系统的特征', keywords: ['并发', '共享', '虚拟', '异步', '并行'] },
    ]
  },
  '1.2': {
    name: '操作系统发展历程',
    tags: [
      { id: 'os-1.2-batch', label: '批处理阶段', keywords: ['单道批处理', '多道批处理', '监督程序'] },
      { id: 'os-1.2-timesharing', label: '分时操作系统', keywords: ['分时', '时间片', '交互'] },
      { id: 'os-1.2-realtime', label: '实时操作系统', keywords: ['实时', '硬实时', '软实时'] },
      { id: 'os-1.2-network', label: '网络和分布式操作系统', keywords: ['网络操作系统', '分布式'] },
    ]
  },
  '1.3': {
    name: '操作系统的运行环境',
    tags: [
      { id: 'os-1.3-mode', label: 'CPU运行模式', keywords: ['内核态', '用户态', '特权指令', '非特权指令'] },
      { id: 'os-1.3-interrupt', label: '中断和异常', keywords: ['中断', '异常', '中断处理', '中断向量'] },
      { id: 'os-1.3-syscall', label: '系统调用', keywords: ['系统调用', '访管指令', '陷入'] },
      { id: 'os-1.3-linkload', label: '程序的链接与装入', keywords: ['静态链接', '动态链接', '装入', '重定位'] },
    ]
  },
  '1.6': {
    name: '虚拟机',
    tags: [
      { id: 'os-1.6-vm', label: '虚拟机的基本概念', keywords: ['虚拟机', '第一类', '第二类', 'Hypervisor'] },
    ]
  },
  '2.1': {
    name: '进程与线程',
    tags: [
      { id: 'os-2.1-concept', label: '进程与线程的基本概念', keywords: ['进程', '线程', 'PCB', '进程控制块'] },
      { id: 'os-2.1-state', label: '进程/线程的状态与转换', keywords: ['就绪', '运行', '阻塞', '创建', '终止', '状态转换'] },
      { id: 'os-2.1-thread', label: '线程的实现', keywords: ['内核级线程', '用户级线程', '线程库'] },
      { id: 'os-2.1-organize', label: '进程与线程的组织与控制', keywords: ['进程组织', '线程组织', '进程控制'] },
      { id: 'os-2.1-ipc', label: '进程间通信', keywords: ['共享内存', '消息传递', '管道', '信号', 'IPC'] },
    ]
  },
  '2.2': {
    name: 'CPU调度',
    tags: [
      { id: 'os-2.2-concept', label: '调度的基本概念', keywords: ['调度', '调度器', '调度时机'] },
      { id: 'os-2.2-goal', label: '调度的目标', keywords: ['CPU利用率', '吞吐量', '周转时间', '等待时间', '响应时间'] },
      { id: 'os-2.2-impl', label: '调度的实现', keywords: ['抢占式', '非抢占式', '闲逛进程', '调度方式'] },
      { id: 'os-2.2-algo', label: 'CPU调度算法', keywords: ['FCFS', 'SJF', '优先级', '时间片轮转', '多级反馈队列', 'HRRN'] },
      { id: 'os-2.2-multi', label: '多处理机调度', keywords: ['多处理机', '负载均衡', '亲和性'] },
      { id: 'os-2.2-context', label: '上下文切换', keywords: ['上下文', '上下文切换', '寄存器保存'] },
    ]
  },
  '2.3': {
    name: '同步与互斥',
    tags: [
      { id: 'os-2.3-concept', label: '同步与互斥的基本概念', keywords: ['同步', '互斥', '临界区', '临界资源'] },
      { id: 'os-2.3-impl', label: '基本的实现方法', keywords: ['软件方法', '硬件方法', 'Peterson', 'TSL', 'Swap'] },
      { id: 'os-2.3-lock', label: '锁', keywords: ['互斥锁', '自旋锁', '忙等待'] },
      { id: 'os-2.3-semaphore', label: '信号量', keywords: ['信号量', 'P操作', 'V操作', 'wait', 'signal', '记录型信号量'] },
      { id: 'os-2.3-cv', label: '条件变量', keywords: ['条件变量', '管程', 'wait', 'signal'] },
      { id: 'os-2.3-classic', label: '经典同步问题', keywords: ['生产者消费者', '读者写者', '哲学家进餐', '理发师'] },
    ]
  },
  '2.4': {
    name: '死锁',
    tags: [
      { id: 'os-2.4-concept', label: '死锁的基本概念', keywords: ['死锁', '互斥', '请求保持', '不可剥夺', '循环等待'] },
      { id: 'os-2.4-prevent', label: '死锁预防', keywords: ['破坏互斥', '破坏请求保持', '破坏不可剥夺', '破坏循环等待'] },
      { id: 'os-2.4-avoid', label: '死锁避免', keywords: ['安全状态', '银行家算法', '安全序列'] },
      { id: 'os-2.4-detect', label: '死锁检测和解除', keywords: ['资源分配图', '死锁定理', '死锁解除'] },
    ]
  },
  '3.1': {
    name: '内存管理概念',
    tags: [
      { id: 'os-3.1-concept', label: '内存管理的基本概念', keywords: ['逻辑地址', '物理地址', '地址变换', '内存保护'] },
      { id: 'os-3.1-alloc', label: '内存分配与回收', keywords: ['内存分配', '内存回收', '动态分区', '静态分区'] },
      { id: 'os-3.1-contiguous', label: '连续分配管理方式', keywords: ['单一连续分配', '固定分区', '动态分区', '首次适应', '最佳适应', '最坏适应'] },
      { id: 'os-3.1-paging', label: '页式管理', keywords: ['分页', '页表', '页框', '地址转换', '快表', 'TLB'] },
      { id: 'os-3.1-segment', label: '段式管理', keywords: ['分段', '段表', '段式存储'] },
      { id: 'os-3.1-segpage', label: '段页式管理', keywords: ['段页式', '段号', '页号'] },
    ]
  },
  '3.2': {
    name: '虚拟内存管理',
    tags: [
      { id: 'os-3.2-concept', label: '虚拟内存基本概念', keywords: ['虚拟内存', '局部性', '时间局部性', '空间局部性'] },
      { id: 'os-3.2-demand', label: '请求页式管理', keywords: ['请求分页', '缺页中断', '页错误'] },
      { id: 'os-3.2-alloc', label: '页框分配与回收', keywords: ['页框分配', '页框回收', '驻留集'] },
      { id: 'os-3.2-replace', label: '页置换算法', keywords: ['OPT', 'FIFO', 'LRU', 'CLOCK', '页面置换', 'Belady'] },
      { id: 'os-3.2-perf', label: '虚拟存储器性能', keywords: ['缺页率', '有效访问时间', '抖动', '工作集'] },
    ]
  },
  '4.1': {
    name: '文件系统基础',
    tags: [
      { id: 'os-4.1-concept', label: '文件的基本概念', keywords: ['文件', '文件类型', '文件属性'] },
      { id: 'os-4.1-metadata', label: '文件元数据和索引节点', keywords: ['inode', '索引节点', '元数据'] },
      { id: 'os-4.1-operate', label: '文件的操作', keywords: ['创建', '删除', '打开', '关闭', '读', '写'] },
      { id: 'os-4.1-protect', label: '文件的保护', keywords: ['访问控制', '文件保护', '访问类型'] },
      { id: 'os-4.1-logical', label: '文件的逻辑结构', keywords: ['顺序文件', '索引文件', '索引顺序文件', '散列文件'] },
      { id: 'os-4.1-physical', label: '文件的物理结构', keywords: ['连续分配', '链接分配', '索引分配', '混合分配'] },
    ]
  },
  '4.2': {
    name: '目录',
    tags: [
      { id: 'os-4.2-concept', label: '目录的基本概念', keywords: ['目录', '文件目录'] },
      { id: 'os-4.2-tree', label: '树形目录', keywords: ['树形目录', '路径', '绝对路径', '相对路径'] },
      { id: 'os-4.2-operate', label: '目录的操作', keywords: ['创建目录', '删除目录', '搜索'] },
      { id: 'os-4.2-link', label: '硬链接和软链接', keywords: ['硬链接', '软链接', '符号链接', '引用计数'] },
    ]
  },
  '4.3': {
    name: '文件系统实现',
    tags: [
      { id: 'os-4.3-layout', label: '文件系统的全局结构', keywords: ['超级块', '块组', '文件系统布局'] },
      { id: 'os-4.3-free', label: '外存空闲空间管理', keywords: ['位示图', '空闲链表', '成组链接法'] },
      { id: 'os-4.3-vfs', label: '虚拟文件系统', keywords: ['VFS', '虚拟文件系统'] },
      { id: 'os-4.3-mount', label: '文件系统挂载', keywords: ['挂载', 'mount', '安装'] },
    ]
  },
  '5.1': {
    name: 'I/O管理概述',
    tags: [
      { id: 'os-5.1-device', label: '设备的基本概念', keywords: ['设备', 'I/O接口', 'I/O端口', '设备分类'] },
      { id: 'os-5.1-control', label: 'I/O控制方式', keywords: ['轮询', '中断', 'DMA', '通道'] },
      { id: 'os-5.1-layer', label: 'I/O软件层次结构', keywords: ['中断处理程序', '设备驱动程序', '设备独立软件', '用户层I/O'] },
      { id: 'os-5.1-api', label: '输入输出应用程序接口', keywords: ['字符设备', '块设备', '网络设备', '阻塞', '非阻塞'] },
    ]
  },
  '5.2': {
    name: '设备管理',
    tags: [
      { id: 'os-5.2-buffer', label: '缓冲区管理', keywords: ['缓冲区', '单缓冲', '双缓冲', '循环缓冲'] },
      { id: 'os-5.2-alloc', label: '设备分配与回收', keywords: ['设备分配', 'SPOOLing', '假脱机'] },
      { id: 'os-5.2-driver', label: '设备驱动程序接口', keywords: ['设备驱动', '驱动程序接口'] },
    ]
  },
  '5.3': {
    name: '磁盘和固态硬盘',
    tags: [
      { id: 'os-5.3-disk', label: '磁盘结构与格式化', keywords: ['磁盘', '磁道', '扇区', '柱面', '格式化'] },
      { id: 'os-5.3-schedule', label: '磁盘调度方法', keywords: ['FCFS', 'SSTF', 'SCAN', 'C-SCAN', 'LOOK', '磁盘调度'] },
      { id: 'os-5.3-ssd', label: '固态硬盘', keywords: ['SSD', '闪存', '磨损均衡', '闪存转换层'] },
    ]
  },
};

function tagQuestion(question, sectionPrefix) {
  const section = KNOWLEDGE_TAGS[sectionPrefix];
  if (!section) return [];

  const text = (question.question + ' ' + question.explanation).toLowerCase();
  const matchedTags = [];

  for (const tag of section.tags) {
    const matchCount = tag.keywords.filter(kw => text.includes(kw.toLowerCase())).length;
    if (matchCount > 0) {
      matchedTags.push({ id: tag.id, label: tag.label, score: matchCount });
    }
  }

  matchedTags.sort((a, b) => b.score - a.score);
  return matchedTags.slice(0, 3).map(t => t.id);
}

function estimateDifficulty(question) {
  const q = question.question || '';
  const exp = question.explanation || '';
  const text = q + ' ' + exp;

  if (/统考真题|考研真题/.test(q)) return 'hard';
  if (/简单|基本|基础/.test(text) && !/复杂|综合|深入/.test(text)) return 'easy';
  if (/复杂|综合|深入|分析|设计/.test(text)) return 'hard';
  return 'medium';
}

function main() {
  console.log('=== 知识点标签构建与题目打标 ===\n');

  const questions = JSON.parse(readFileSync(join(DATA_DIR, '2026王道操作系统_exam.json'), 'utf-8'));

  console.log(`加载 ${questions.length} 道题目`);

  let totalTags = 0;
  let taggedCount = 0;

  for (const q of questions) {
    const sectionPrefix = q.chapter.split(' ')[0];
    const tags = tagQuestion(q, sectionPrefix);

    if (tags.length > 0) {
      q.nodeId = tags[0];
      taggedCount++;
    }
    totalTags += tags.length;

    q.difficulty = estimateDifficulty(q);
  }

  console.log(`\n打标完成:`);
  console.log(`  已打标题目: ${taggedCount}/${questions.length} (${(taggedCount/questions.length*100).toFixed(1)}%)`);
  console.log(`  总标签命中: ${totalTags}`);

  const difficultyCount = {};
  for (const q of questions) difficultyCount[q.difficulty] = (difficultyCount[q.difficulty] || 0) + 1;
  console.log(`  难度分布: ${JSON.stringify(difficultyCount)}`);

  const tagCount = {};
  for (const q of questions) {
    if (q.nodeId) tagCount[q.nodeId] = (tagCount[q.nodeId] || 0) + 1;
  }
  console.log(`\n标签分布 (前15):`);
  const sorted = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 15);
  for (const [tag, count] of sorted) {
    console.log(`  ${tag}: ${count}题`);
  }

  writeFileSync(join(DATA_DIR, '2026王道操作系统_exam.json'), JSON.stringify(questions, null, 2));
  console.log(`\n已保存打标结果`);

  const tagLib = {};
  for (const [prefix, section] of Object.entries(KNOWLEDGE_TAGS)) {
    for (const tag of section.tags) {
      tagLib[tag.id] = { ...tag, section: prefix, sectionName: section.name };
    }
  }
  writeFileSync(join(DATA_DIR, 'os_knowledge_tags.json'), JSON.stringify(tagLib, null, 2));
  console.log(`知识标签库已保存到: ${join(DATA_DIR, 'os_knowledge_tags.json')}`);
}

main();
