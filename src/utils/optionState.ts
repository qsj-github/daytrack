/**
 * 选项状态机（A1 五态判定，纯函数便于单测）。
 * 状态语义与 PracticeCard 历史判定保持一致，仅收敛为单一出口。
 */
export type OptionState = 'default' | 'selected' | 'correct' | 'wrong';

export interface OptionStateInput {
  letter: string;
  multi: boolean;
  isExamMode: boolean;
  isAnswered: boolean;
  selected: string;
  multiSelected: ReadonlySet<string>;
  userAnswer?: string;
  answer: string;
}

/**
 * 判定单个选项的状态：
 * - 考试模式：选中即 selected，不显示对错
 * - 已答：正确项 correct、用户误选项 wrong（多选逐项判定）
 * - 未答：当前选中 selected
 */
export function getOptionState({
  letter, multi, isExamMode, isAnswered,
  selected, multiSelected, userAnswer, answer,
}: OptionStateInput): OptionState {
  if (isExamMode) {
    return multi
      ? (multiSelected.has(letter) ? 'selected' : 'default')
      : (letter === selected ? 'selected' : 'default');
  }
  if (isAnswered) {
    if (multi) {
      const correctLetters = answer.split(',').map(s => s.trim());
      const userLetters = (userAnswer || '').split(',').map(s => s.trim());
      if (correctLetters.includes(letter)) return 'correct';
      if (userLetters.includes(letter)) return 'wrong';
      return 'default';
    }
    if (letter === answer) return 'correct';
    if (letter === userAnswer) return 'wrong';
    return 'default';
  }
  return multi
    ? (multiSelected.has(letter) ? 'selected' : 'default')
    : (letter === selected ? 'selected' : 'default');
}

/** 状态 → 行/字母块样式（淡色底 + 同色描边，避免实色白字刺眼） */
export const OPTION_STATE_STYLE: Record<OptionState, { border: string; bg: string; letterBg: string; letterBorder: string; letterColor: string }> = {
  default: {
    border: 'var(--opt-border)',
    bg: 'var(--opt-bg)',
    letterBg: 'transparent',
    letterBorder: 'var(--opt-border)',
    letterColor: 'var(--color-slate)',
  },
  selected: {
    border: 'var(--opt-selected-border)',
    bg: 'var(--opt-selected-bg)',
    letterBg: 'var(--opt-selected-bg)',
    letterBorder: 'var(--color-primary)',
    letterColor: 'var(--color-primary)',
  },
  correct: {
    border: 'var(--opt-correct-border)',
    bg: 'var(--opt-correct-bg)',
    letterBg: 'var(--opt-correct-bg)',
    letterBorder: 'var(--color-success)',
    letterColor: 'var(--color-success)',
  },
  wrong: {
    border: 'var(--opt-wrong-border)',
    bg: 'var(--opt-wrong-bg)',
    letterBg: 'var(--opt-wrong-bg)',
    letterBorder: 'var(--color-error)',
    letterColor: 'var(--color-error)',
  },
};
