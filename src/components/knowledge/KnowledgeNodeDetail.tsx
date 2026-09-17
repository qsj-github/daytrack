import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, BookOpen, Target, Zap, ArrowRight, ListChecks, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import type { KnowledgeNode, PracticeQuestion, PracticeRecord } from '../../types';
import { cn } from '../../utils/cn';
import { getTextbookQuestions, getQuestionById } from '../../data/questions';
import { db } from '../../lib/db';
import { usePracticeStore } from '../../store/usePracticeStore';
import { useAuthStore } from '../../store/useAuthStore';
import type { NodeMasteryMap } from './KnowledgeGraph';

interface NodeMasteryInfo {
  examFrequency: number;
  masteryScore: number;
  totalQuestions: number;
  attempted?: number;
  correct?: number;
}

interface Props {
  node: KnowledgeNode;
  allNodes: KnowledgeNode[];
  masteryMap?: NodeMasteryMap;
  onClose: () => void;
  onJump?: (nodeId: string) => void;
  onPractice?: (nodeId: string) => void;
  nodeMastery?: NodeMasteryInfo;
  /** 当前科目 id（与教材页路由一致），配合 textbookNodeId 显示跳转按钮 */
  subject?: string;
  /** 教材章节 nodeId（由图谱→教材映射计算），null 时隐藏按钮 */
  textbookNodeId?: string | null;
}

const DIFF_LABEL: Record<string, string> = { easy: '简单', medium: '中等', hard: '困难' };
const DIFF_COLOR: Record<string, string> = {
  easy: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  medium: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
  hard: 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400',
};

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

export function KnowledgeNodeDetail({ node, allNodes, masteryMap, onClose, onJump, onPractice, nodeMastery, subject, textbookNodeId }: Props) {
  const navigate = useNavigate();
  // 错题记录必须按当前账号过滤：多账号共用同一浏览器时不过滤会把上一账号
  // 的错题算进来（数量泄露 + 以其记录发起错题练习会话）
  const currentUserId = useAuthStore((s) => s.currentUser?.id || 'main');
  const mMap = useMemo<NodeMasteryMap>(() => masteryMap ?? new Map(), [masteryMap]);
  const children = useMemo(() => allNodes.filter((n) => n.parentId === node.id), [allNodes, node.id]);
  const prerequisites = useMemo(
    () => allNodes.filter((n) => node.prerequisites?.includes(n.id)),
    [allNodes, node],
  );
  const related = useMemo(
    () => allNodes.filter((n) => n.prerequisites?.includes(node.id)),
    [allNodes, node],
  );

  // 反向链接：共享题目的其他节点
  const backlinks = useMemo(() => {
    if (!node.relatedQuestions?.length) return [];
    const questionSet = new Set(node.relatedQuestions);
    return allNodes
      .filter((n) => n.id !== node.id && n.relatedQuestions?.some((qid) => questionSet.has(qid)))
      .slice(0, 10);
  }, [allNodes, node]);

  const practiced = (nodeMastery?.attempted ?? 0) > 0;

  // ---- related questions ----
  const [relatedQuestions, setRelatedQuestions] = useState<PracticeQuestion[]>([]);
  const [recordsMap, setRecordsMap] = useState<Map<string, PracticeRecord>>(new Map());

  // 本知识点的错题（最新一次作答为错的记录），用于"重做错题"联动
  const wrongRecords = useMemo(
    () => [...recordsMap.values()].filter(r => !r.isCorrect),
    [recordsMap],
  );

  const [startingWrongPractice, setStartingWrongPractice] = useState(false);
  const handleStartWrongPractice = async () => {
    if (wrongRecords.length === 0 || startingWrongPractice) return;
    setStartingWrongPractice(true);
    try {
      const ok = await usePracticeStore.getState().startWrongQuestionPracticeByIds(
        wrongRecords.map(r => r.id),
      );
      if (ok) {
        navigate('/practice');
      } else {
        // 题目已失效，跳错题本管理页兜底
        navigate('/wrong-note-summary');
      }
    } finally {
      setStartingWrongPractice(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function load() {
      let questions: PracticeQuestion[] = [];

      if (node.relatedQuestions && node.relatedQuestions.length > 0) {
        questions = node.relatedQuestions
          .map((id) => getQuestionById(id))
          .filter((q): q is PracticeQuestion => !!q);
      } else if (node.subject) {
        questions = getTextbookQuestions(node.subject, node.chapter);
      }

      questions = questions.slice(0, 20);

      // fetch practice records for these questions
      const ids = questions.map((q) => q.id);
      const recMap = new Map<string, PracticeRecord>();
      try {
        const records = await db.practiceRecords
          .where('questionId').anyOf(ids)
          .and((r) => r.userId === currentUserId)
          .toArray();
        for (const r of records) {
          const existing = recMap.get(r.questionId);
          if (!existing || (r.answeredAt ?? 0) > (existing.answeredAt ?? 0)) {
            recMap.set(r.questionId, r);
          }
        }
      } catch {
        // ignore
      }

      if (!cancelled) {
        setRelatedQuestions(questions);
        setRecordsMap(recMap);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [node.id, node.relatedQuestions, node.subject, node.chapter, currentUserId]);

  return (
    <div className="w-full h-full flex flex-col bg-white dark:bg-gray-900 overflow-y-auto">
      {/* header */}
      <div className="sticky top-0 z-10 bg-white/95 dark:bg-gray-900/95 backdrop-blur border-b border-gray-100 dark:border-gray-800 px-5 py-4 flex items-center justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 truncate">{node.label}</h2>
          {node.chapter && (
            <p className="text-xs text-gray-400 mt-0.5">{node.chapter}</p>
          )}
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400">
          <X size={18} />
        </button>
      </div>

      <div className="px-5 py-4 space-y-5 flex-1">
        {/* mastery */}
        <section>
          <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">掌握度</h3>
          {practiced && nodeMastery ? (
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <span className={cn('text-3xl font-bold', masteryColor(nodeMastery.masteryScore))}>
                  {nodeMastery.masteryScore}%
                </span>
                <div className="flex-1 h-2.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className={cn('h-full rounded-full transition-all', masteryBg(nodeMastery.masteryScore))}
                    style={{ width: `${nodeMastery.masteryScore}%` }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="bg-gray-50 dark:bg-gray-800 rounded-lg py-2">
                  <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{nodeMastery.totalQuestions}</div>
                  <div className="text-xs text-gray-400">相关题目</div>
                </div>
                <div className="bg-gray-50 dark:bg-gray-800 rounded-lg py-2">
                  <div className="text-lg font-bold text-green-600 dark:text-green-400">{nodeMastery.attempted ?? 0}</div>
                  <div className="text-xs text-gray-400">已练习</div>
                </div>
                <div className="bg-gray-50 dark:bg-gray-800 rounded-lg py-2">
                  <div className="text-lg font-bold text-red-500 dark:text-red-400">{nodeMastery.examFrequency}</div>
                  <div className="text-xs text-gray-400">真题考频</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-6 text-gray-400 text-sm">
              <Target size={28} className="mx-auto mb-2 opacity-40" />
              暂无练习记录
            </div>
          )}
        </section>

        {/* textbook link */}
        {subject && textbookNodeId && (
          <button
            onClick={() => navigate(`/textbook/${subject}/${textbookNodeId}`)}
            className="w-full py-2 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-1.5 border border-primary-200 dark:border-primary-800 text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20"
          >
            <BookOpen size={14} />
            去教材学习对应章节
          </button>
        )}
        {onPractice && node.subject && (
          <button
            onClick={() => onPractice(node.id)}
            disabled={!node.relatedQuestions?.length && !nodeMastery?.totalQuestions}
            className={cn(
              'w-full py-2 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-1.5',
              (node.relatedQuestions?.length || nodeMastery?.totalQuestions)
                ? 'bg-primary-500 text-white hover:bg-primary-600'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-400 cursor-not-allowed',
            )}
          >
            <Target size={14} />
            针对此知识点练习
            {(node.relatedQuestions?.length || nodeMastery?.totalQuestions) ? ` (${node.relatedQuestions?.length || nodeMastery?.totalQuestions}题)` : ''}
          </button>
        )}
        {wrongRecords.length > 0 && (
          <button
            onClick={handleStartWrongPractice}
            disabled={startingWrongPractice}
            className="w-full py-2 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-1.5 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
          >
            <RotateCcw size={14} />
            重做本知识点错题
            {startingWrongPractice ? '…' : ` (${wrongRecords.length}题)`}
          </button>
        )}

        {/* exam frequency */}
        {nodeMastery && nodeMastery.examFrequency > 0 && (
          <section>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">真题考频</h3>
            <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl p-4">
              <div className="flex items-center gap-3">
                <span className="text-3xl font-bold text-amber-600 dark:text-amber-400">{nodeMastery.examFrequency}</span>
                <span className="text-sm text-amber-700 dark:text-amber-300">次出现在历年真题中</span>
              </div>
              <div className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                共 {nodeMastery.totalQuestions} 道相关题目
              </div>
            </div>
          </section>
        )}

        {/* meta */}
        <section>
          <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">节点信息</h3>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-gray-500">难度</span>
              <span className={cn('px-2 py-0.5 rounded-full text-xs font-bold', DIFF_COLOR[node.difficulty])}>
                {DIFF_LABEL[node.difficulty]}
              </span>
            </div>
            {node.chapter && (
              <div className="flex items-center justify-between">
                <span className="text-gray-500">章节</span>
                <span className="text-gray-700 dark:text-gray-300">{node.chapter}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-gray-500">层级</span>
              <span className="text-gray-700 dark:text-gray-300">
                {node.level === 0 ? '学科根节点' : node.level === 1 ? '章节点' : '知识点'}
              </span>
            </div>
          </div>
        </section>

        {/* prerequisites */}
        {prerequisites.length > 0 && (
          <section>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">前置依赖</h3>
            <div className="space-y-1.5">
              {prerequisites.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onJump?.(p.id)}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-sm text-left transition-colors group"
                >
                  <ArrowRight size={14} className="text-gray-400 group-hover:text-primary-500 shrink-0" />
                  <span className="text-gray-700 dark:text-gray-300 truncate">{p.label}</span>
                  {p.chapter && <span className="text-xs text-gray-400 ml-auto shrink-0">{p.chapter}</span>}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* children */}
        {children.length > 0 && (
          <section>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">子知识点</h3>
            <div className="space-y-1.5">
              {children.map((c) => {
                const cm = mMap.get(c.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => onJump?.(c.id)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-sm text-left transition-colors group"
                  >
                    <BookOpen size={14} className="text-gray-400 group-hover:text-primary-500 shrink-0" />
                    <span className="text-gray-700 dark:text-gray-300 truncate">{c.label}</span>
                    {cm?.practiced && (
                      <span className={cn('text-xs font-bold ml-auto shrink-0', masteryColor(cm.mastery))}>
                        {cm.mastery}%
                      </span>
                    )}
                    {!cm?.practiced && (
                      <span className="text-xs text-gray-400 ml-auto shrink-0">未练习</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* related (nodes that depend on this one) */}
        {related.length > 0 && (
          <section>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">
              <Zap size={12} className="inline mr-1" />
              依赖此节点
            </h3>
            <div className="space-y-1.5">
              {related.map((r) => (
                <button
                  key={r.id}
                  onClick={() => onJump?.(r.id)}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-sm text-left transition-colors group"
                >
                  <ArrowRight size={14} className="text-gray-400 group-hover:text-primary-500 shrink-0" />
                  <span className="text-gray-700 dark:text-gray-300 truncate">{r.label}</span>
                  {r.chapter && <span className="text-xs text-gray-400 ml-auto shrink-0">{r.chapter}</span>}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* backlinks (nodes sharing questions) */}
        {backlinks.length > 0 && (
          <section>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">
              反向链接（共享题目）
            </h3>
            <div className="space-y-1.5">
              {backlinks.map((b) => {
                const sharedCount = b.relatedQuestions.filter((qid) => node.relatedQuestions.includes(qid)).length;
                return (
                  <button
                    key={b.id}
                    onClick={() => onJump?.(b.id)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-sm text-left transition-colors group"
                  >
                    <ArrowRight size={14} className="text-gray-400 group-hover:text-primary-500 shrink-0" />
                    <span className="text-gray-700 dark:text-gray-300 truncate flex-1">{b.label}</span>
                    <span className="text-[10px] text-gray-400 bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded shrink-0">
                      {sharedCount} 题共享
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* related questions */}
        {relatedQuestions.length > 0 && (
          <section>
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">
              <ListChecks size={12} className="inline mr-1" />
              相关题目
            </h3>
            <div className="space-y-1.5">
              {relatedQuestions.map((q, idx) => {
                const rec = recordsMap.get(q.id);
                const preview = q.question.length > 60 ? q.question.slice(0, 60) + '...' : q.question;
                return (
                  <button
                    key={q.id}
                    onClick={() => navigate(`/practice?questionId=${q.id}`)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-sm text-left transition-colors group"
                  >
                    <span className="text-xs text-gray-400 font-mono w-5 shrink-0">{idx + 1}</span>
                    <span className="text-gray-700 dark:text-gray-300 truncate flex-1">{preview}</span>
                    {rec && (
                      rec.isCorrect
                        ? <CheckCircle2 size={14} className="text-green-500 shrink-0" />
                        : <XCircle size={14} className="text-red-500 shrink-0" />
                    )}
                    <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0', DIFF_COLOR[q.difficulty])}>
                      {DIFF_LABEL[q.difficulty]}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
