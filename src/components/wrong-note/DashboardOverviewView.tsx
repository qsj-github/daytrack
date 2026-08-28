import { useMemo } from 'react';
import { deriveMasteryLevel, useWrongNoteStore } from '@/store/useWrongNoteStore';
import { getQuestionById } from '@/data/questions';
import { getErrorGeneColor } from '@/utils/masteryColor';
import type { PracticeRecord } from '@/types';

interface Props {
  allRecords: PracticeRecord[];
  genesByRecordId: Map<string, { id: string; category: string }[]>;
  onNavigate: (view: 'manage', filter?: string) => void;
  onStartRedoByIds: (records: PracticeRecord[]) => void;
  reviewQueue: PracticeRecord[];
}

const ERROR_GENE_LABEL: Record<string, string> = {
  'concept-forgotten': '概念遗忘',
  'concept-misunderstood': '概念误解',
  'application-failure': '应用困难',
  'confusion': '概念混淆',
  'misreading': '审题不清',
  'careless': '粗心大意',
  'calculation': '计算失误',
  'method': '方法不当',
  'time-pressure': '时间压力',
  'logic-gap': '逻辑跳跃',
  '概念混淆': '概念混淆',
  '记忆偏差': '记忆偏差',
  '粗心': '粗心大意',
  '逻辑断链': '逻辑跳跃',
  '操作失误': '方法不当',
  '知识盲区': '应用困难',
  '题目理解': '审题不清',
  '表达不规范': '表达不规范',
};

export default function DashboardOverviewView({
  allRecords,
  genesByRecordId,
  onStartRedoByIds,
  reviewQueue,
}: Props) {
  const { plans } = useWrongNoteStore();

  const stats = useMemo(() => {
    const total = allRecords.length;
    let mastered = 0, learning = 0, failing = 0;
    const examMap = new Map<string, PracticeRecord[]>();

    allRecords.forEach(r => {
      const plan = plans.find(p => p.recordIds.includes(r.id));
      const level = deriveMasteryLevel(r, plan);
      if (level === 'mastered') mastered++;
      else if (level === 'failing' || level === 'struggling') failing++;
      else learning++;

      const examTitle = getQuestionById(r.questionId)?.sourceLabel || r.subject || '未分类';
      const list = examMap.get(examTitle) || [];
      list.push(r);
      examMap.set(examTitle, list);
    });

    const masteredPct = total > 0 ? Math.round((mastered / total) * 100) : 0;
    return { total, mastered, learning, failing, masteredPct, examList: Array.from(examMap.entries()) };
  }, [allRecords, plans]);

  const geneStats = useMemo(() => {
    const map = new Map<string, number>();
    genesByRecordId.forEach(genes => {
      genes.forEach(g => {
        const label = ERROR_GENE_LABEL[g.category] || g.category;
        map.set(label, (map.get(label) || 0) + 1);
      });
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [genesByRecordId]);

  return (
    <div className="grid gap-5 lg:grid-cols-[2fr_1fr] items-start">
      {/* 左侧：总览数据卡 */}
      <div className="relative pixel-card p-5">
        <span className="pixel-deco pixel-deco-square" style={{ top: 8, right: 12 }} />
        <div className="flex items-center justify-between gap-4 pb-4 mb-4" style={{ borderBottom: '2px dashed var(--color-hairline-soft)' }}>
          <div>
            <span className="text-2xl font-bold" style={{ color: 'var(--color-primary)' }}>{reviewQueue.length}</span>
            <span className="text-[13px] ml-1" style={{ color: 'var(--color-muted)' }}>/ {stats.total} 今日待复习</span>
          </div>
        </div>

        {/* 4 列统计：像素小卡 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3" style={{ background: 'var(--color-surface-soft)', border: '2px solid var(--color-hairline)', borderRadius: 2 }}>
            <div className="text-xs mb-2 flex items-center justify-between" style={{ color: 'var(--color-muted)' }}>
              总错题 <span style={{ color: 'var(--color-ink)' }}>●</span>
            </div>
            <div className="text-2xl font-bold" style={{ color: 'var(--color-ink)' }}>
              {stats.total}<span className="text-xs font-normal ml-1" style={{ color: 'var(--color-muted)' }}>题</span>
            </div>
          </div>
          <div className="p-3" style={{ background: 'var(--color-success-soft)', border: '2px solid var(--color-success)', borderRadius: 2 }}>
            <div className="text-xs mb-2 flex items-center justify-between" style={{ color: 'var(--color-muted)' }}>
              已掌握 <span style={{ color: 'var(--color-success)' }}>●</span>
            </div>
            <div className="text-2xl font-bold" style={{ color: 'var(--color-success)' }}>
              {stats.mastered}
            </div>
            <span className="pixel-badge pixel-badge-success mt-1" style={{ fontSize: 10 }}>{stats.masteredPct}%</span>
          </div>
          <div className="p-3" style={{ background: 'var(--color-warning-soft)', border: '2px solid var(--color-warning)', borderRadius: 2 }}>
            <div className="text-xs mb-2 flex items-center justify-between" style={{ color: 'var(--color-muted)' }}>
              学习中 <span style={{ color: 'var(--color-warning)' }}>●</span>
            </div>
            <div className="text-2xl font-bold" style={{ color: 'var(--color-warning)' }}>{stats.learning}</div>
          </div>
          <div className="p-3" style={{ background: 'var(--color-error-soft)', border: '2px solid var(--color-error)', borderRadius: 2 }}>
            <div className="text-xs mb-2 flex items-center justify-between" style={{ color: 'var(--color-muted)' }}>
              薄弱 <span style={{ color: 'var(--color-error)' }}>●</span>
            </div>
            <div className="text-2xl font-bold" style={{ color: 'var(--color-error)' }}>{stats.failing}</div>
          </div>
        </div>
      </div>

      {/* 右侧：错因分布 */}
      <div className="pixel-card p-5 flex flex-col">
        <div className="text-sm font-bold mb-3 flex items-center justify-between" style={{ color: 'var(--color-ink)' }}>
          错因分布
          <span className="text-xs font-normal" style={{ color: 'var(--color-muted)' }}>按频次降序</span>
        </div>
        {geneStats.length === 0 ? (
          <div className="text-center py-10" style={{ color: 'var(--color-muted)' }}>
            <div className="text-2xl mb-2">◷</div>
            暂无错因分析数据
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {geneStats.slice(0, 6).map(([label, count]) => {
              const maxCount = geneStats[0]?.[1] ?? 1;
              const pct = Math.round((count / maxCount) * 100);
              return (
                <div key={label} className="flex items-center gap-3">
                  <span className="text-xs w-20 shrink-0" style={{ color: 'var(--color-steel)' }}>{label}</span>
                  <div className="pixel-progress flex-1" style={{ height: 8 }}>
                    <div className="pixel-progress-fill" style={{ width: `${pct}%`, background: getErrorGeneColor(label) }} />
                  </div>
                  <span className="text-xs font-bold w-6 text-right" style={{ color: 'var(--color-ink)' }}>{count}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 底部：复习列表（跨两列） */}
      <div className="pixel-card p-5 lg:col-span-2">
        <div className="text-base font-bold mb-4" style={{ color: 'var(--color-ink)' }}>按试卷复习</div>
        {stats.examList.length === 0 ? (
          <div className="text-center py-8" style={{ color: 'var(--color-muted)' }}>
            <p className="text-sm">暂无错题记录</p>
          </div>
        ) : (
          <div className="pixel-list flex flex-col">
            {stats.examList.map(([examTitle, records], idx) => {
              const subjectName = records[0]?.subject || '未分类';
              return (
                <div
                  key={examTitle}
                  className="flex items-center justify-between py-4 px-2"
                  style={{ borderBottom: idx === stats.examList.length - 1 ? 'none' : '2px dashed var(--color-hairline-soft)' }}
                >
                  <div>
                    <div className="text-[15px] font-bold mb-1" style={{ color: 'var(--color-ink)' }}>{subjectName}</div>
                    <div className="text-[13px]" style={{ color: 'var(--color-muted)' }}>{records.length} 道错题</div>
                  </div>
                  <button
                    onClick={() => onStartRedoByIds(records)}
                    className="pixel-btn pixel-btn-primary"
                  >
                    复习
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
