import { useState, useMemo } from 'react';
import { Search, Link2, X } from 'lucide-react';
import { getTextbookQuestions, getAllSubjects } from '../data/questions';

interface QuestionLinkerProps {
  linkedIds: string[];
  onLink: (questionId: string) => void;
  onUnlink: (questionId: string) => void;
}

export function QuestionLinker({ linkedIds, onLink, onUnlink }: QuestionLinkerProps) {
  const [search, setSearch] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);

  const subjectOptions = useMemo(() => getAllSubjects(), []);

  const results = useMemo(() => {
    if (!selectedSubject) return [];
    const questions = getTextbookQuestions(selectedSubject);
    if (!search.trim()) return questions.slice(0, 20);
    const q = search.trim().toLowerCase();
    return questions.filter((item) =>
      item.id.toLowerCase().includes(q) ||
      (item.question && item.question.toLowerCase().includes(q)) ||
      (item.chapter && item.chapter.toLowerCase().includes(q))
    ).slice(0, 20);
  }, [selectedSubject, search]);

  const linkedSet = useMemo(() => new Set(linkedIds), [linkedIds]);

  return (
    <div className="space-y-3">
      <p className="text-caption-bold" style={{ color: 'var(--color-steel)' }}>关联题目</p>

      {linkedIds.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {linkedIds.map((id) => (
            <span
              key={id}
              className="inline-flex items-center gap-1 text-caption px-2 py-1 rounded-full"
              style={{ backgroundColor: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' }}
            >
              {id}
              <button type="button" onClick={() => onUnlink(id)} className="hover:opacity-70">
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <select
          value={selectedSubject || ''}
          onChange={(e) => setSelectedSubject(e.target.value || null)}
          className="text-caption px-2 py-1.5 rounded-md border"
          style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)', color: 'var(--color-ink)' }}
        >
          <option value="">选择科目</option>
          {subjectOptions.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>

        <div className="flex-1 relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--color-steel)' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索题目 ID 或内容..."
            className="w-full text-caption pl-8 pr-3 py-1.5 rounded-md border"
            style={{ borderColor: 'var(--color-hairline)', backgroundColor: 'var(--color-surface)', color: 'var(--color-ink)' }}
          />
        </div>
      </div>

      {selectedSubject && results.length > 0 && (
        <div className="max-h-48 overflow-y-auto space-y-1 rounded-md p-2" style={{ backgroundColor: 'var(--color-surface)' }}>
          {results.map((q) => {
            const linked = linkedSet.has(q.id);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => linked ? onUnlink(q.id) : onLink(q.id)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left transition-colors"
                style={{
                  backgroundColor: linked ? 'var(--card-tint-sky)' : 'transparent',
                  color: linked ? 'var(--color-link-blue)' : 'var(--color-ink)',
                }}
              >
                <Link2 size={12} style={{ opacity: linked ? 1 : 0.3 }} />
                <span className="text-caption-bold flex-shrink-0">{q.id}</span>
                <span className="text-caption truncate">{q.question?.slice(0, 50) || q.chapter || ''}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
