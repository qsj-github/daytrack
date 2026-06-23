import { renderHook } from '@testing-library/react';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';

function fireKey(key: string, opts: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, ...opts });
  window.dispatchEvent(event);
}

describe('useKeyboardShortcuts', () => {
  it('triggers selectOption on 1-4 keys', () => {
    const handlers = {
      selectOption: vi.fn(),
      submitMulti: vi.fn(),
      prev: vi.fn(),
      next: vi.fn(),
      toggleBookmark: vi.fn(),
      toggleMark: vi.fn(),
      toggleExplanation: vi.fn(),
      requestHint: vi.fn(),
      showHelp: vi.fn(),
    };
    renderHook(() => useKeyboardShortcuts(handlers, true));
    fireKey('2');
    expect(handlers.selectOption).toHaveBeenCalledWith(2);
  });

  it('triggers prev/next on arrow keys', () => {
    const handlers = {
      selectOption: vi.fn(), submitMulti: vi.fn(), prev: vi.fn(), next: vi.fn(),
      toggleBookmark: vi.fn(), toggleMark: vi.fn(), toggleExplanation: vi.fn(),
      requestHint: vi.fn(), showHelp: vi.fn(),
    };
    renderHook(() => useKeyboardShortcuts(handlers, true));
    fireKey('ArrowLeft');
    fireKey('ArrowRight');
    expect(handlers.prev).toHaveBeenCalledTimes(1);
    expect(handlers.next).toHaveBeenCalledTimes(1);
  });

  it('ignores keys when disabled', () => {
    const handlers = {
      selectOption: vi.fn(), submitMulti: vi.fn(), prev: vi.fn(), next: vi.fn(),
      toggleBookmark: vi.fn(), toggleMark: vi.fn(), toggleExplanation: vi.fn(),
      requestHint: vi.fn(), showHelp: vi.fn(),
    };
    renderHook(() => useKeyboardShortcuts(handlers, false));
    fireKey('1');
    expect(handlers.selectOption).not.toHaveBeenCalled();
  });

  it('ignores keys when focus is in input/textarea', () => {
    const handlers = {
      selectOption: vi.fn(), submitMulti: vi.fn(), prev: vi.fn(), next: vi.fn(),
      toggleBookmark: vi.fn(), toggleMark: vi.fn(), toggleExplanation: vi.fn(),
      requestHint: vi.fn(), showHelp: vi.fn(),
    };
    renderHook(() => useKeyboardShortcuts(handlers, true));
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
    expect(handlers.selectOption).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it('triggers showHelp on Shift+?', () => {
    const handlers = {
      selectOption: vi.fn(), submitMulti: vi.fn(), prev: vi.fn(), next: vi.fn(),
      toggleBookmark: vi.fn(), toggleMark: vi.fn(), toggleExplanation: vi.fn(),
      requestHint: vi.fn(), showHelp: vi.fn(),
    };
    renderHook(() => useKeyboardShortcuts(handlers, true));
    fireKey('?', { shiftKey: true });
    expect(handlers.showHelp).toHaveBeenCalledTimes(1);
  });

  it('ignores Ctrl/Meta combos', () => {
    const handlers = {
      selectOption: vi.fn(), submitMulti: vi.fn(), prev: vi.fn(), next: vi.fn(),
      toggleBookmark: vi.fn(), toggleMark: vi.fn(), toggleExplanation: vi.fn(),
      requestHint: vi.fn(), showHelp: vi.fn(),
    };
    renderHook(() => useKeyboardShortcuts(handlers, true));
    fireKey('1', { ctrlKey: true });
    expect(handlers.selectOption).not.toHaveBeenCalled();
  });
});
