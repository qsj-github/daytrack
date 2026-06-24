import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { PracticePreferenceBar } from '../PracticePreferenceBar';
import { useUserPreferenceStore } from '../../../store/useUserPreferenceStore';

const subjects = [
  { id: 'ds', name: '数据结构' },
  { id: 'co', name: '计算机组成' },
];

const chapters = ['树', '图', '排序'];

describe('PracticePreferenceBar', () => {
  beforeEach(() => {
    localStorage.clear();
    useUserPreferenceStore.setState({
      mode: 'exam',
      explanationDisplay: 'after-submit',
    });
  });

  it('renders subjects and chapters', () => {
    render(
      <PracticePreferenceBar
        subjects={subjects}
        activeSubject="ds"
        onSubjectChange={vi.fn()}
        activeChapter=""
        chapters={chapters}
        onChapterChange={vi.fn()}
      />
    );
    expect(screen.getByText('数据结构')).toBeTruthy();
    expect(screen.getByText('计算机组成')).toBeTruthy();
    expect(screen.getByText('全部章节')).toBeTruthy();
  });

  it('calls onSubjectChange when subject button clicked', () => {
    const onSubjectChange = vi.fn();
    render(
      <PracticePreferenceBar
        subjects={subjects}
        activeSubject="ds"
        onSubjectChange={onSubjectChange}
        activeChapter=""
        chapters={chapters}
        onChapterChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText('计算机组成'));
    expect(onSubjectChange).toHaveBeenCalledWith('co');
  });

  it('calls onChapterChange when chapter selected', () => {
    const onChapterChange = vi.fn();
    render(
      <PracticePreferenceBar
        subjects={subjects}
        activeSubject="ds"
        onSubjectChange={vi.fn()}
        activeChapter=""
        chapters={chapters}
        onChapterChange={onChapterChange}
      />
    );
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '图' } });
    expect(onChapterChange).toHaveBeenCalledWith('图');
  });

  it('updates practice mode in store when mode button clicked', () => {
    render(
      <PracticePreferenceBar
        subjects={subjects}
        activeSubject="ds"
        onSubjectChange={vi.fn()}
        activeChapter=""
        chapters={chapters}
        onChapterChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText('背题模式'));
    expect(useUserPreferenceStore.getState().mode).toBe('study');
  });

  it('updates explanation display in store when select changed', () => {
    render(
      <PracticePreferenceBar
        subjects={subjects}
        activeSubject="ds"
        onSubjectChange={vi.fn()}
        activeChapter=""
        chapters={chapters}
        onChapterChange={vi.fn()}
      />
    );
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[selects.length - 1], { target: { value: 'always-expand' } });
    expect(useUserPreferenceStore.getState().explanationDisplay).toBe('always-expand');
  });
});
