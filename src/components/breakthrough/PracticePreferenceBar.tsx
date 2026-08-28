import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { PracticeModePreference, ExplanationDisplay } from '../../types';
import { useUserPreferenceStore } from '../../store/useUserPreferenceStore';

interface SubjectOption {
  id: string;
  name: string;
}

interface PracticePreferenceBarProps {
  subjects: SubjectOption[];
  activeSubject: string;
  onSubjectChange: (subjectId: string) => void;
  activeChapter: string;
  chapters: string[];
  onChapterChange: (chapter: string) => void;
}

export const PracticePreferenceBar: React.FC<PracticePreferenceBarProps> = ({
  subjects,
  activeSubject,
  onSubjectChange,
  activeChapter,
  chapters,
  onChapterChange,
}) => {
  const { mode, explanationDisplay, setMode, setExplanationDisplay } = useUserPreferenceStore();

  return (
    <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
      {/* 左侧：科目 filter-tag + 章节选择 */}
      <div className="flex gap-2 items-center flex-wrap">
        {subjects.map((s) => (
          <button
            key={s.id}
            onClick={() => onSubjectChange(s.id)}
            className="px-4 py-1.5 text-[13px]"
            style={{
              border: '2px solid var(--color-hairline)',
              borderRadius: 2,
              color: activeSubject === s.id ? 'var(--color-primary)' : 'var(--color-steel)',
              background: activeSubject === s.id ? 'var(--color-primary-light)' : 'var(--color-canvas)',
              boxShadow: activeSubject === s.id ? '2px 2px 0 0 var(--color-primary)' : '2px 2px 0 0 var(--pixel-shadow-color, rgba(42,42,58,0.85))',
              fontWeight: activeSubject === s.id ? 700 : 500,
            }}
          >
            {s.name}
          </button>
        ))}
        <div className="relative inline-flex items-center gap-1 px-3 py-1.5 text-[13px] cursor-pointer" style={{ color: 'var(--color-steel)' }}>
          <select
            value={activeChapter}
            onChange={(e) => onChapterChange(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer"
          >
            <option value="">全部章节</option>
            {chapters.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <span>{activeChapter || '王道 · 全部章节'}</span>
          <ChevronDown size={13} style={{ color: 'var(--color-muted)' }} />
        </div>
      </div>

      {/* 右侧：模式切换 + 解析显示 */}
      <div className="flex gap-3 items-center">
        <div className="pixel-tab-group">
          {[
            { value: 'study' as PracticeModePreference, label: '背题模式' },
            { value: 'exam' as PracticeModePreference, label: '考试模式' },
          ].map((m) => (
            <button
              key={m.value}
              onClick={() => setMode(m.value)}
              className={`pixel-tab ${mode === m.value ? 'active' : ''}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div
          className="relative inline-flex items-center gap-1 px-3 py-1.5 text-[13px] cursor-pointer"
          style={{ border: '2px solid var(--color-hairline)', borderRadius: 2, color: 'var(--color-steel)', background: 'var(--color-canvas)' }}
        >
          <select
            value={explanationDisplay}
            onChange={(e) => setExplanationDisplay(e.target.value as ExplanationDisplay)}
            className="absolute inset-0 opacity-0 cursor-pointer"
          >
            <option value="after-submit">答题后显示解析</option>
            <option value="always-expand">默认展开解析</option>
            <option value="always-collapse">默认折叠解析</option>
          </select>
          <span>
            {explanationDisplay === 'always-expand'
              ? '默认展开解析'
              : explanationDisplay === 'always-collapse'
                ? '默认折叠解析'
                : '答题后显示解析'}
          </span>
          <ChevronDown size={13} style={{ color: 'var(--color-muted)' }} />
        </div>
      </div>
    </div>
  );
};
