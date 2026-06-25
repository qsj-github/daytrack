import { useState, useMemo, useCallback } from 'react';

export type WrongNoteView = 'dashboard' | 'manage';

interface ViewStateMachine {
  current: WrongNoteView;
  setView: (v: WrongNoteView) => void;
  hasDueReviews: boolean;
}

/**
 * 视图状态机：
 * - 默认 dashboard（Bento 总览）
 * - 用户可随时手动切换到 manage
 * - 答题/复习统一跳转刷题中心（/practice），不再在错题本内置刷题界面
 */
export function useWrongNoteView(dueCount: number): ViewStateMachine {
  const hasDueReviews = dueCount > 0;

  const [manualOverride, setManualOverride] = useState<WrongNoteView | null>(null);

  const current: WrongNoteView = manualOverride ?? 'dashboard';

  const setView = useCallback((v: WrongNoteView) => {
    setManualOverride(v);
  }, []);

  return useMemo(() => ({ current, setView, hasDueReviews }), [current, setView, hasDueReviews]);
}
