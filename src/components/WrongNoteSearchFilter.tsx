import { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';
import type { MasteryLevel, ErrorGeneCategory } from '@/types';

export interface FilterState {
  keyword: string;
  subject: string;
  errorCategory: ErrorGeneCategory | '';
  masteryLevel: MasteryLevel | '';
  dateRange: 'all' | 'today' | 'week' | 'month';
}

interface WrongNoteSearchFilterProps {
  onFilterChange: (filters: FilterState) => void;
  subjects: string[];
  totalCount: number;
  filteredCount: number;
}

const ERROR_LABELS: Record<ErrorGeneCategory, string> = {
  'concept-forgotten': '概念遗忘',
  'concept-misunderstood': '概念误解',
  'application-failure': '应用困难',
  'confusion': '知识混淆',
  'misreading': '审题不清',
  'careless': '粗心失误',
  'calculation': '计算失误',
  'method': '方法不当',
  'time-pressure': '时间压力',
  'logic-gap': '逻辑跳跃',
};

const MASTERY_LABELS: Record<MasteryLevel, string> = {
  new: '未练',
  failing: '薄弱',
  struggling: '挣扎',
  learning: '学习中',
  mastered: '已掌握',
};

const DATE_LABELS: Record<FilterState['dateRange'], string> = {
  all: '全部',
  today: '今天',
  week: '本周',
  month: '本月',
};

const ERROR_CATEGORIES: ErrorGeneCategory[] = [
  'concept-forgotten', 'concept-misunderstood', 'application-failure',
  'confusion', 'misreading', 'careless', 'calculation', 'method',
  'time-pressure', 'logic-gap',
];

const MASTERY_LEVELS: MasteryLevel[] = ['new', 'failing', 'struggling', 'learning', 'mastered'];

const DATE_RANGES: FilterState['dateRange'][] = ['all', 'today', 'week', 'month'];

function PillButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={active ? 'pill-tab-active' : 'pill-tab'}
      style={
        active
          ? { backgroundColor: 'var(--color-ink-deep)', color: 'var(--color-on-dark)', borderColor: 'var(--color-ink-deep)' }
          : undefined
      }
    >
      {label}
    </button>
  );
}

export function WrongNoteSearchFilter({
  onFilterChange,
  subjects,
  totalCount,
  filteredCount,
}: WrongNoteSearchFilterProps) {
  const [keyword, setKeyword] = useState('');
  const [subject, setSubject] = useState('');
  const [errorCategory, setErrorCategory] = useState<ErrorGeneCategory | ''>('');
  const [masteryLevel, setMasteryLevel] = useState<MasteryLevel | ''>('');
  const [dateRange, setDateRange] = useState<FilterState['dateRange']>('all');
  const [showFilters, setShowFilters] = useState(true);

  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  const hasActiveFilters = subject !== '' || errorCategory !== '' || masteryLevel !== '' || dateRange !== 'all' || keyword.trim() !== '';

  const emitFilterChange = useCallback(
    (next: FilterState) => {
      onFilterChange(next);
    },
    [onFilterChange],
  );

  // Debounce keyword
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      emitFilterChange({ keyword: keyword.trim(), subject, errorCategory, masteryLevel, dateRange });
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [keyword, subject, errorCategory, masteryLevel, dateRange, emitFilterChange]);

  const handleClear = () => {
    setKeyword('');
    setSubject('');
    setErrorCategory('');
    setMasteryLevel('');
    setDateRange('all');
  };

  return (
    <div className="max-w-lg mx-auto space-y-3">
      {/* Search box */}
      <div className="relative">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: 'var(--color-steel)' }}
        />
        <input
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="搜索错题关键词..."
          className="input-field w-full !pl-9 !pr-9"
          style={{ borderRadius: 'var(--radius-lg)' }}
        />
        {keyword && (
          <button
            onClick={() => setKeyword('')}
            className="absolute right-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--color-steel)' }}
            aria-label="清除搜索"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Filter toggle + count + clear */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters((v) => !v)}
            className="inline-flex items-center gap-1.5 text-caption-bold"
            style={{ color: showFilters ? 'var(--color-ink)' : 'var(--color-steel)' }}
            aria-expanded={showFilters}
          >
            <SlidersHorizontal size={14} />
            筛选
          </button>
          <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
            显示 {filteredCount} / {totalCount} 条
          </span>
        </div>
        {hasActiveFilters && (
          <button
            onClick={handleClear}
            className="inline-flex items-center gap-1 text-caption"
            style={{ color: 'var(--color-error)' }}
          >
            <X size={12} />
            清除筛选
          </button>
        )}
      </div>

      {/* Filter pills */}
      {showFilters && (
        <div className="space-y-2.5">
          {/* Subject */}
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none flex-nowrap">
            <PillButton label="全部" active={subject === ''} onClick={() => setSubject('')} />
            {subjects.map((s) => (
              <PillButton key={s} label={s} active={subject === s} onClick={() => setSubject(s)} />
            ))}
          </div>

          {/* Error category */}
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none flex-nowrap">
            <PillButton label="全部类型" active={errorCategory === ''} onClick={() => setErrorCategory('')} />
            {ERROR_CATEGORIES.map((cat) => (
              <PillButton
                key={cat}
                label={ERROR_LABELS[cat]}
                active={errorCategory === cat}
                onClick={() => setErrorCategory(cat)}
              />
            ))}
          </div>

          {/* Mastery level */}
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none flex-nowrap">
            <PillButton label="全部掌握度" active={masteryLevel === ''} onClick={() => setMasteryLevel('')} />
            {MASTERY_LEVELS.map((lvl) => (
              <PillButton
                key={lvl}
                label={MASTERY_LABELS[lvl]}
                active={masteryLevel === lvl}
                onClick={() => setMasteryLevel(lvl)}
              />
            ))}
          </div>

          {/* Date range */}
          <div className="flex gap-1.5 flex-wrap">
            {DATE_RANGES.map((dr) => (
              <PillButton
                key={dr}
                label={DATE_LABELS[dr]}
                active={dateRange === dr}
                onClick={() => setDateRange(dr)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
