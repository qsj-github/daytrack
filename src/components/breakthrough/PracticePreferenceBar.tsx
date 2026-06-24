import React from 'react';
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
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex bg-[var(--color-canvas)] border border-[var(--color-hairline)] rounded-lg p-1">
        {subjects.map((s) => (
          <button
            key={s.id}
            onClick={() => onSubjectChange(s.id)}
            className={`px-4 py-1.5 rounded-md text-sm font-semibold transition-colors ${
              activeSubject === s.id
                ? 'bg-[var(--card-tint-lavender)] text-[var(--color-primary)]'
                : 'text-[var(--color-steel)] hover:text-[var(--color-ink)]'
            }`}
          >
            {s.name}
          </button>
        ))}
      </div>

      <select
        value={activeChapter}
        onChange={(e) => onChapterChange(e.target.value)}
        className="px-3 py-2 rounded-lg border border-[var(--color-hairline)] bg-[var(--color-canvas)] text-sm text-[var(--color-ink)]"
      >
        <option value="">全部章节</option>
        {chapters.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>

      <div className="ml-auto flex items-center gap-2">
        <div className="flex bg-[var(--color-canvas)] border border-[var(--color-hairline)] rounded-lg p-1">
          {[
            { value: 'study' as PracticeModePreference, label: '背题模式' },
            { value: 'exam' as PracticeModePreference, label: '考试模式' },
          ].map((m) => (
            <button
              key={m.value}
              onClick={() => setMode(m.value)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                mode === m.value
                  ? 'bg-[var(--color-primary)] text-white'
                  : 'text-[var(--color-steel)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <select
          value={explanationDisplay}
          onChange={(e) => setExplanationDisplay(e.target.value as ExplanationDisplay)}
          className="px-3 py-2 rounded-lg border border-[var(--color-hairline)] bg-[var(--color-canvas)] text-xs font-semibold text-[var(--color-steel)]"
        >
          <option value="after-submit">答题后显示解析</option>
          <option value="always-expand">默认展开解析</option>
          <option value="always-collapse">默认折叠解析</option>
        </select>
      </div>
    </div>
  );
};
