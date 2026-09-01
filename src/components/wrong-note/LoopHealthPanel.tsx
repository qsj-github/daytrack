import { useEffect, useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { deriveMasteryLevel, useWrongNoteStore } from '@/store/useWrongNoteStore';
import { getQueueStats } from '@/services/aiOfflineQueue';
import { getSyncStats, type SyncStats } from '@/services/sync/practiceSync';
import { getQuestionById } from '@/data/questions';
import { isChoiceLike } from '@/utils/answerCheck';
import type { PracticeRecord, WeaknessPlan } from '@/types';

interface Props {
  records: PracticeRecord[];
}

interface FunnelCounts {
  total: number;
  diagnosed: number;
  planned: number;
  progressing: number;
  mastered: number;
}

const PROGRESSING_PHASES: WeaknessPlan['phase'][] = ['learning', 'practicing', 'reviewing'];

/** 错题 → 诊断 → 入计划 → 推进 → 掌握 的闭环漏斗(嵌套收敛) */
function calcFunnel(records: PracticeRecord[], plans: WeaknessPlan[]): FunnelCounts {
  const planByRecordId = new Map<string, WeaknessPlan>();
  plans.forEach(p => p.recordIds.forEach(rid => planByRecordId.set(rid, p)));

  let diagnosed = 0;
  let planned = 0;
  let progressing = 0;
  let mastered = 0;
  records.forEach(r => {
    if (r.errorGene) diagnosed++;
    const plan = planByRecordId.get(r.id);
    if (plan) {
      planned++;
      if (PROGRESSING_PHASES.includes(plan.phase)) progressing++;
    }
    if (deriveMasteryLevel(r, plan) === 'mastered') mastered++;
  });
  return { total: records.length, diagnosed, planned, progressing, mastered };
}

const FUNNEL_SEGMENTS: { key: keyof FunnelCounts; label: string; color: string }[] = [
  { key: 'total', label: '错题总数', color: 'var(--color-ink)' },
  { key: 'diagnosed', label: '已诊断', color: 'var(--color-primary)' },
  { key: 'planned', label: '已入计划', color: 'var(--color-primary)' },
  { key: 'progressing', label: '计划推进中', color: 'var(--color-warning)' },
  { key: 'mastered', label: '已掌握', color: 'var(--color-success)' },
];

interface SignalItem {
  label: string;
  value: string;
  alert: boolean;
  hint: string;
}

/**
 * 错题闭环健康度面板
 *
 * 漏斗暴露闭环断点(哪一段流失大),健康信号卡聚合五个旁路指标:
 * 未诊断选择型错题 / 诊断重试队列 / 同步 outbox / SM-2 到期 / 逾期补弱计划。
 * failed>0 或未诊断>0 标红,提示需要人工干预。
 */
export default function LoopHealthPanel({ records }: Props) {
  const { plans, getStats, getDueReviews } = useWrongNoteStore();
  const [queueStats] = useState(() => getQueueStats());
  const [syncStats, setSyncStats] = useState<SyncStats | null>(null);

  useEffect(() => {
    // mount 时异步取同步计数(db 查询);失败保持 null 显示 —
    let cancelled = false;
    getSyncStats()
      .then(s => { if (!cancelled) setSyncStats(s); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const funnel = useMemo(() => calcFunnel(records, plans), [records, plans]);

  const undiagnosedChoice = useMemo(
    () => records.filter(r => {
      const q = getQuestionById(r.questionId);
      return !r.errorGene && !!q && isChoiceLike(q);
    }).length,
    [records],
  );

  const sm2Due = getStats().due;
  const overduePlans = getDueReviews().length;

  const signals: SignalItem[] = [
    {
      label: '未诊断选择型错题',
      value: String(undiagnosedChoice),
      alert: undiagnosedChoice > 0,
      hint: '应有错因诊断而没有,可到管理页手动重试',
    },
    {
      label: '诊断重试队列',
      value: `${queueStats.pending} 待重试 / ${queueStats.failed} 失败`,
      alert: queueStats.failed > 0,
      hint: '离线队列待消费与最终失败数',
    },
    {
      label: '同步待上报',
      value: syncStats ? `${syncStats.pending} 待同步 / ${syncStats.failed} 失败` : '—',
      alert: (syncStats?.failed ?? 0) > 0,
      hint: 'outbox 冲刷状态,failed 需人工排查',
    },
    {
      label: 'SM-2 今日到期',
      value: String(sm2Due),
      alert: false,
      hint: 'nextReviewAt 已到或未排期的错题',
    },
    {
      label: '逾期补弱计划',
      value: String(overduePlans),
      alert: false,
      hint: 'nextReviewAt 已过且未 mastered 的计划',
    },
  ];

  return (
    <div className="pixel-card p-5">
      <span className="pixel-deco pixel-deco-star" style={{ top: 8, right: 12 }} />
      <div className="flex items-center gap-2 mb-4">
        <Activity size={14} style={{ color: 'var(--color-primary)' }} />
        <h3 className="text-sm font-bold m-0" style={{ color: 'var(--color-ink)' }}>
          闭环健康度
        </h3>
        <span className="text-caption ml-1" style={{ color: 'var(--color-muted)' }}>
          错题 → 诊断 → 计划 → 推进 → 掌握
        </span>
      </div>

      {/* 漏斗分段条:每段宽度按该段数量/总数 */}
      <div className="flex w-full h-4 gap-0.5 mb-2" role="presentation">
        {FUNNEL_SEGMENTS.map(seg => {
          const n = funnel[seg.key];
          const pct = funnel.total > 0 ? (n / funnel.total) * 100 : 0;
          return (
            <div
              key={seg.key}
              data-testid={`funnel-seg-${seg.key}`}
              title={`${seg.label} ${n}`}
              style={{
                width: `${pct}%`,
                minWidth: n > 0 ? '4px' : 0,
                backgroundColor: n > 0 ? seg.color : 'var(--color-hairline-soft)',
                borderRadius: 2,
              }}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mb-4">
        {FUNNEL_SEGMENTS.map(seg => (
          <span key={seg.key} className="text-caption flex items-center gap-1" style={{ color: 'var(--color-muted)' }}>
            <span
              className="inline-block w-2 h-2"
              style={{ backgroundColor: funnel[seg.key] > 0 ? seg.color : 'var(--color-hairline-soft)' }}
            />
            {seg.label}
            <b className="font-bold" data-testid={`funnel-num-${seg.key}`} style={{ color: 'var(--color-ink)' }}>
              {funnel[seg.key]}
            </b>
          </span>
        ))}
      </div>

      {/* 健康信号卡:异常项标红 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {signals.map(s => (
          <div
            key={s.label}
            className="p-3"
            data-testid={`signal-${s.label}`}
            style={{
              background: s.alert ? 'var(--color-error-soft)' : 'var(--color-surface-soft)',
              border: `2px solid ${s.alert ? 'var(--color-error)' : 'var(--color-hairline)'}`,
              borderRadius: 2,
            }}
          >
            <div className="text-caption mb-1" style={{ color: 'var(--color-muted)' }}>{s.label}</div>
            <div className="text-lg font-bold" data-testid={`signal-value-${s.label}`} style={{ color: s.alert ? 'var(--color-error)' : 'var(--color-ink)' }}>
              {s.value}
            </div>
            <div className="text-micro mt-1" style={{ color: 'var(--color-muted)' }}>{s.hint}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
