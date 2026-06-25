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
    <div className="flex gap-3 items-center flex-wrap">
      {/* 科目 tabs */}
      <div
        className="flex gap-0.5 rounded-[10px] p-[3px]"
        style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-hairline)' }}
      >
        {subjects.map((s) => (
          <button
            key={s.id}
            onClick={() => onSubjectChange(s.id)}
            className="px-4 py-[7px] rounded-[8px] text-[13px] font-semibold transition-colors"
            style={{
              background: activeSubject === s.id ? 'var(--color-primary-light)' : 'transparent',
              color: activeSubject === s.id ? 'var(--color-primary)' : 'var(--color-steel)',
            }}
          >
            {s.name}
          </button>
        ))}
      </div>

      {/* 章节选择 */}
      <div
        className="relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-[13px] cursor-pointer"
        style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-hairline)', color: 'var(--color-ink)' }}
      >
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

      {/* 偏好组 */}
      <div className="flex items-center gap-2 ml-auto">
        {/* 模式切换 segmented */}
        <div
          className="flex rounded-[8px] p-0.5"
          style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-hairline)' }}
        >
          {[
            { value: 'study' as PracticeModePreference, label: '背题模式' },
            { value: 'exam' as PracticeModePreference, label: '考试模式' },
          ].map((m) => (
            <button
              key={m.value}
              onClick={() => setMode(m.value)}
              className="px-3 py-1.5 rounded-[6px] text-xs font-bold transition-colors"
              style={{
                background: mode === m.value ? 'var(--color-primary)' : 'transparent',
                color: mode === m.value ? '#fff' : 'var(--color-steel)',
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* 解析显示 dropdown */}
        <div
          className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-semibold cursor-pointer"
          style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-hairline)', color: 'var(--color-steel)' }}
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
          <span>答题后显示解析</span>
          <ChevronDown size={13} style={{ color: 'var(--color-muted)' }} />
        </div>
      </div>
    </div>
  );
};
