import { useEffect, useRef } from 'react';

export interface ShortcutHandlers {
  selectOption: (n: 1 | 2 | 3 | 4) => void;
  submitMulti: () => void;
  prev: () => void;
  next: () => void;
  toggleBookmark: () => void;
  toggleMark: () => void;
  toggleExplanation: () => void;
  requestHint: () => void;
  showHelp: () => void;
}

/**
 * 全局键盘快捷键。用 ref 持有最新 handlers，避免父组件每次渲染创建新对象导致频繁解绑。
 * enabled=false 时完全禁用（如完成页）。
 */
export function useKeyboardShortcuts(handlers: ShortcutHandlers, enabled: boolean) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.matches('select, button') || target.isContentEditable)
      ) return;
      if (e.ctrlKey || e.metaKey) return;
      const h = handlersRef.current;

      switch (e.key) {
        case '1':
        case '2':
        case '3':
        case '4':
          h.selectOption(parseInt(e.key, 10) as 1 | 2 | 3 | 4);
          break;
        case 'Enter':
          h.submitMulti();
          break;
        case 'ArrowLeft':
          h.prev();
          break;
        case 'a':
        case 'A':
          h.prev();
          break;
        case 'ArrowRight':
          h.next();
          break;
        case 'd':
        case 'D':
          h.next();
          break;
        case ' ':
          e.preventDefault();
          h.toggleBookmark();
          break;
        case 'm':
        case 'M':
          h.toggleMark();
          break;
        case 'e':
        case 'E':
          h.toggleExplanation();
          break;
        case 'h':
        case 'H':
          h.requestHint();
          break;
        case '?':
          if (e.shiftKey) h.showHelp();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
