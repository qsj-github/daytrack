import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import type { PracticeRecord } from '@/types';
import { SUBJECTS } from '@/data/knowledgeBase';

interface Props {
  records: PracticeRecord[];
}

export function SubjectBarChart({ records }: Props) {
  const subjectMap = new Map<string, { total: number; correct: number }>();
  records.forEach(r => {
    const prev = subjectMap.get(r.subject) || { total: 0, correct: 0 };
    prev.total++;
    if (r.isCorrect) prev.correct++;
    subjectMap.set(r.subject, prev);
  });

  const data = SUBJECTS
    .filter(s => subjectMap.has(s.id))
    .map(s => {
      const stat = subjectMap.get(s.id)!;
      return {
        name: s.name.replace('王道·', ''),
        正确: stat.correct,
        错误: stat.total - stat.correct,
      };
    });

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-56" style={{ color: 'var(--color-steel)' }}>
        暂无数据
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} barGap={4}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-hairline)" />
        <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            borderRadius: '8px',
            fontSize: '13px',
          }}
        />
        <Legend />
        <Bar dataKey="正确" fill="var(--color-success)" radius={[4, 4, 0, 0]} />
        <Bar dataKey="错误" fill="var(--color-error)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
