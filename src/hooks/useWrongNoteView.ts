import { useState, useMemo, useCallback } from 'react';

export type WrongNoteView = 'focus' | 'dashboard' | 'manage';

interface ViewStateMachine {
  current: WrongNoteView;
  setView: (v: WrongNoteView) => void;
  hasDueReviews: boolean;
}

/**
 * 视图状态机：
 * - 有待复习题目 → 默认 focus（沉浸复习）
 * - 无待复习题目 → 默认 dashboard（Bento 总览）
 * - 用户可随时手动切换
 */
export function useWrongNoteView(dueCount: number): ViewStateMachine {
  const hasDueReviews = dueCount > 0;

  const [manualOverride, setManualOverride] = useState<WrongNoteView | null>(null);

  const current: WrongNoteView = manualOverride ?? (hasDueReviews ? 'focus' : 'dashboard');

  const setView = useCallback((v: WrongNoteView) => {
    setManualOverride(v);
  }, []);

  return useMemo(() => ({ current, setView, hasDueReviews }), [current, setView, hasDueReviews]);
}
