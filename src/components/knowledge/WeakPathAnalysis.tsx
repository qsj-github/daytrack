import { useMemo } from 'react';
import { GitBranch, AlertTriangle, ArrowRight, Zap } from 'lucide-react';
import type { KnowledgeNode, KnowledgeProgress } from '../../types';
import { cn } from '../../utils/cn';

interface Props {
  node: KnowledgeNode;
  allNodes: KnowledgeNode[];
  progress: KnowledgeProgress[];
  onJump?: (nodeId: string) => void;
}

/* ------------------------------------------------------------------ */
/*  helpers                                                           */
/* ------------------------------------------------------------------ */

function masteryColor(m: number) {
  if (m >= 80) return 'text-emerald-600 dark:text-emerald-400';
  if (m >= 60) return 'text-green-600 dark:text-green-400';
  if (m >= 40) return 'text-yellow-600 dark:text-yellow-400';
  if (m >= 20) return 'text-orange-600 dark:text-orange-400';
  return 'text-red-600 dark:text-red-400';
}

function masteryBg(m: number) {
  if (m >= 80) return 'bg-emerald-500';
  if (m >= 60) return 'bg-green-500';
  if (m >= 40) return 'bg-yellow-500';
  if (m >= 20) return 'bg-orange-500';
  return 'bg-red-500';
}

function getMastery(nodeId: string, progress: KnowledgeProgress[]): number {
  const p = progress.find((pr) => pr.nodeId === nodeId);
  return p && p.practiceCount > 0 ? p.mastery : 0;
}

/* ------------------------------------------------------------------ */
/*  BFS 反向遍历：从当前节点沿 prerequisites 回溯，收集完整前置路径     */
/* ------------------------------------------------------------------ */

function buildPrePath(startId: string, allNodes: KnowledgeNode[]): string[] {
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]));
  const visited = new Set<string>();
  const path: string[] = [];

  // BFS: 队列存待展开节点
  const queue: string[] = [startId];
  visited.add(startId);

  // 记录 BFS 拓扑顺序，后续反转得到 从基础→当前 的路径
  const topoOrder: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    topoOrder.push(current);
    const nd = nodeMap.get(current);
    if (!nd) continue;
    for (const preId of nd.prerequisites) {
      if (!visited.has(preId) && nodeMap.has(preId)) {
        visited.add(preId);
        queue.push(preId);
      }
    }
  }

  // 反转：从最基础前置 → 当前节点
  topoOrder.reverse();

  // 去重并保持顺序（BFS 已保证 visited 去重，这里反转即可）
  for (const id of topoOrder) {
    path.push(id);
  }

  return path;
}

/* ------------------------------------------------------------------ */
/*  component                                                         */
/* ------------------------------------------------------------------ */

export function WeakPathAnalysis({ node, allNodes, progress, onJump }: Props) {
  const nodeMap = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);

  // 生成路径节点列表
  const pathNodes = useMemo(() => {
    const ids = buildPrePath(node.id, allNodes);
    return ids
      .map((id) => nodeMap.get(id)!)
      .filter(Boolean)
      .map((nd) => ({
        node: nd,
        mastery: getMastery(nd.id, progress),
      }));
  }, [node.id, allNodes, nodeMap, progress]);

  // 无前置依赖
  const hasPrereqs = pathNodes.length > 1; // 至少含自身 + 一个前置

  // 瓶颈节点：路径中掌握度最低的节点（排除掌握度为 0 但从未练习的节点，优先选练过的）
  const bottleneck = useMemo(() => {
    if (!hasPrereqs) return null;
    const candidates = pathNodes.filter((p) => p.mastery > 0 || p.node.id === node.id);
    if (candidates.length === 0) return pathNodes[0];
    return candidates.reduce((min, cur) => (cur.mastery < min.mastery ? cur : min));
  }, [pathNodes, hasPrereqs, node.id]);

  /* ---- render ---- */

  return (
    <div className="w-full h-full flex flex-col bg-[var(--color-surface)] overflow-y-auto">
      {/* header */}
      <div className="sticky top-0 z-10 bg-[var(--color-surface)]/95 backdrop-blur border-b border-[var(--color-hairline)] px-5 py-4">
        <div className="flex items-center gap-2">
          <GitBranch size={18} className="text-primary-500 shrink-0" />
          <h2 className="text-lg font-bold text-[var(--color-ink)]">薄弱路径分析</h2>
        </div>
        <p className="text-xs text-gray-400 mt-1">
          从「{node.label}」回溯前置依赖，定位薄弱环节
        </p>
      </div>

      <div className="px-5 py-4 flex-1">
        {!hasPrereqs ? (
          /* ---- 无前置依赖 ---- */
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <GitBranch size={40} className="text-gray-300 dark:text-gray-600 mb-4" />
            <p className="text-sm text-gray-500 dark:text-gray-400 max-w-xs">
              该知识点无前置依赖，可直接学习
            </p>
          </div>
        ) : (
          /* ---- 路径可视化 ---- */
          <div className="relative">
            {/* 纵向连接线 */}
            <div className="absolute left-[18px] top-6 bottom-6 w-0.5 bg-gray-200 dark:bg-gray-700" />

            <div className="space-y-0">
              {pathNodes.map((item, idx) => {
                const isBottleneck = bottleneck?.node.id === item.node.id;
                const isCurrent = item.node.id === node.id;
                const isLast = idx === pathNodes.length - 1;

                return (
                  <div key={item.node.id} className="relative flex items-start gap-4 pb-4">
                    {/* 圆点 */}
                    <div
                      className={cn(
                        'relative z-10 mt-3 w-[10px] h-[10px] rounded-full border-2 shrink-0',
                        isBottleneck
                          ? 'border-red-500 bg-red-500'
                          : isCurrent
                            ? 'border-primary-500 bg-primary-500'
                            : 'border-gray-300 dark:border-gray-600 bg-[var(--color-surface)]',
                      )}
                    />

                    {/* 卡片 */}
                    <div
                      className={cn(
                        'flex-1 rounded-xl border px-4 py-3 transition-colors',
                        isBottleneck
                          ? 'border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/20'
                          : 'border-[var(--color-hairline)] bg-white dark:bg-gray-800/60',
                      )}
                    >
                      {/* 上行：名称 + 标签 */}
                      <div className="flex items-center gap-2 mb-2">
                        <span
                          className={cn(
                            'text-sm font-semibold truncate',
                            isBottleneck
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-[var(--color-ink)]',
                          )}
                        >
                          {item.node.label}
                        </span>

                        {isCurrent && (
                          <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400 font-bold">
                            当前
                          </span>
                        )}

                        {isBottleneck && !isCurrent && (
                          <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 font-bold">
                            <AlertTriangle size={10} />
                            瓶颈
                          </span>
                        )}

                        {/* 连接箭头指示 */}
                        {!isLast && (
                          <ArrowRight size={12} className="ml-auto text-gray-300 dark:text-gray-600 shrink-0 rotate-90 absolute -bottom-1 left-[13px]" />
                        )}
                      </div>

                      {/* 掌握度条 */}
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                          <div
                            className={cn('h-full rounded-full transition-all', masteryBg(item.mastery))}
                            style={{ width: `${Math.max(item.mastery, 2)}%` }}
                          />
                        </div>
                        <span
                          className={cn(
                            'text-xs font-bold tabular-nums shrink-0',
                            masteryColor(item.mastery),
                          )}
                        >
                          {item.mastery}%
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 瓶颈提示 + 补强按钮 */}
            {bottleneck && (
              <div className="mt-6 p-4 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/10">
                <div className="flex items-start gap-3">
                  <AlertTriangle size={20} className="text-red-500 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-red-700 dark:text-red-400">
                      瓶颈节点：{bottleneck.node.label}
                    </p>
                    <p className="text-xs text-red-600/80 dark:text-red-400/70 mt-1">
                      掌握度仅 {bottleneck.mastery}%，是当前路径中最薄弱的环节。建议优先补强此知识点。
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => onJump?.(bottleneck.node.id)}
                  className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition-colors"
                >
                  <Zap size={15} />
                  开始补强
                  <ArrowRight size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
