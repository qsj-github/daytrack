import { useEffect, useRef, useState, useCallback } from "react";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import type { PartialBlock } from "@blocknote/core";
import "@blocknote/mantine/style.css";
import "@blocknote/core/fonts/inter.css";
import "./BlockEditor.css";
import { usePageStore } from "../store/usePageStore";
import { FileText } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Page } from "../types";

interface BlockEditorProps {
  content: object[];
  onChange: (blocks: object[]) => void;
  editable?: boolean;
}

interface LinkMenuState {
  show: boolean;
  query: string;
  top: number;
  left: number;
  selectedIndex: number;
}

export function BlockEditor({ content, onChange, editable = true }: BlockEditorProps) {
  const navigate = useNavigate();
  const editorContainerRef = useRef<HTMLDivElement>(null);

  // ✅ 修复：只声明一次 linkMenu 状态
  const [linkMenu, setLinkMenu] = useState<LinkMenuState>({
    show: false,
    query: '',
    top: 0,
    left: 0,
    selectedIndex: 0,
  });

  const editor = useCreateBlockNote({
    initialContent: content.length > 0 ? (content as PartialBlock[]) : undefined,
  });

  // ✅ 修复：通过 getState 获取 pages，避免 useEffect 依赖问题
  const getFilteredPages = useCallback((query: string): Page[] => {
    const { pages } = usePageStore.getState();
    if (query) {
      return pages
        .filter(p => p.title.toLowerCase().includes(query.toLowerCase()))
        .slice(0, 6);
    }
    return pages.slice(0, 6);
  }, []);

  // 根据当前 query 计算过滤后的页面
  const filteredPages = getFilteredPages(linkMenu.query);

  const showLinkMenu = useCallback((top: number, left: number) => {
    setLinkMenu(prev => ({ ...prev, show: true, top, left, query: '', selectedIndex: 0 }));
  }, []);

  const updateQuery = useCallback((query: string) => {
    setLinkMenu(prev => ({ ...prev, query, selectedIndex: 0 }));
  }, []);

  const hideLinkMenu = useCallback(() => {
    setLinkMenu(prev => ({ ...prev, show: false }));
  }, []);

  // ✅ 修复：使用 getState 获取 pages，不依赖 pages 变量
  useEffect(() => {
    if (!editor || !editorContainerRef.current) return;

    const container = editorContainerRef.current;

    const handleInput = (e: Event) => {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;

      const range = selection.getRangeAt(0);
      const textNode = range.startContainer;
      if (textNode.nodeType !== Node.TEXT_NODE) return;

      const text = textNode.textContent || '';
      const cursorPos = range.startOffset;
      const textBefore = text.substring(0, cursorPos);

      if (textBefore.endsWith('[[')) {
        const rect = range.getBoundingClientRect();
        showLinkMenu(rect.bottom + 4, rect.left);
      } else if (textBefore.includes('[[') && !textBefore.includes(']]')) {
        const query = textBefore.split('[[')[1] || '';
        updateQuery(query);
        const rect = range.getBoundingClientRect();
        showLinkMenu(rect.bottom + 4, rect.left);
      }
    };

    container.addEventListener('input', handleInput);
    return () => container.removeEventListener('input', handleInput);
    // ✅ 只依赖 editor，不依赖 pages
  }, [editor, showLinkMenu, updateQuery]);

  // 键盘导航
  useEffect(() => {
    if (!linkMenu.show) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setLinkMenu(prev => ({
          ...prev,
          selectedIndex: Math.min(prev.selectedIndex + 1, filteredPages.length - 1),
        }));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setLinkMenu(prev => ({
          ...prev,
          selectedIndex: Math.max(prev.selectedIndex - 1, 0),
        }));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredPages[linkMenu.selectedIndex]) {
          insertPageLink(filteredPages[linkMenu.selectedIndex]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        hideLinkMenu();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [linkMenu.show, linkMenu.selectedIndex, filteredPages, hideLinkMenu]);

  // 插入页面链接
  const insertPageLink = useCallback((page: Page) => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    const textNode = range.startContainer;
    if (textNode.nodeType !== Node.TEXT_NODE) return;

    const text = textNode.textContent || '';
    const cursorPos = range.startOffset;
    const textBefore = text.substring(0, cursorPos);
    const textAfter = text.substring(cursorPos);

    const linkStart = textBefore.lastIndexOf('[[');
    if (linkStart === -1) return;

    const newText = textBefore.substring(0, linkStart) + `[[${page.title}]]` + textAfter;
    textNode.textContent = newText;

    const newPos = linkStart + page.title.length + 4;
    range.setStart(textNode, newPos);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);

    hideLinkMenu();
  }, [hideLinkMenu]);

  // 点击链接文本导航
  useEffect(() => {
    if (!editorContainerRef.current) return;

    const container = editorContainerRef.current;

    const handleClick = (e: MouseEvent) => {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;

      const text = selection.toString();
      if (text.match(/\[\[[^\]]+\]\]/)) {
        const pageTitle = text.replace(/\[\[|\]\]/g, '');
        // ✅ 使用 getState 获取最新的 pages
        const { pages } = usePageStore.getState();
        const page = pages.find(p => p.title === pageTitle);

        if (page) {
          if (page.type === 'journal' && page.date) {
            navigate(`/journal/${page.date}`);
          } else {
            navigate(`/doc/${page.id}`);
          }
        }
      }
    };

    container.addEventListener('mouseup', handleClick);
    return () => container.removeEventListener('mouseup', handleClick);
  }, [navigate]);

  // 点击外部关闭菜单
  useEffect(() => {
    if (!linkMenu.show) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (editorContainerRef.current && !editorContainerRef.current.contains(e.target as Node)) {
        hideLinkMenu();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [linkMenu.show, hideLinkMenu]);

  return (
    <div className="min-h-[500px]" ref={editorContainerRef}>
      {content.length === 0 && !editable && (
        <div className="p-10 text-center text-gray-400 dark:text-gray-600">
          这一天没有记录想法...
        </div>
      )}
      <BlockNoteView
        editor={editor}
        onChange={() => {
          onChange(editor.document);
        }}
        editable={editable}
        theme="light"
      />

      {/* 页面链接建议菜单 */}
      {linkMenu.show && (
        <div
          className="fixed z-[100] bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 py-1 max-h-56 overflow-y-auto min-w-56"
          style={{ top: linkMenu.top, left: linkMenu.left }}
        >
          <div className="px-3 py-1.5 text-xs text-gray-400 border-b border-gray-100 dark:border-gray-700">
            链接到页面
          </div>
          {filteredPages.length > 0 ? (
            filteredPages.map((page: Page, index: number) => (
              <button
                key={page.id}
                onClick={() => insertPageLink(page)}
                className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm ${
                  index === linkMenu.selectedIndex
                    ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
                    : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
              >
                <FileText size={14} className="text-gray-400 flex-shrink-0" />
                <span className="truncate flex-1">{page.title}</span>
                <span className="text-xs text-gray-400">
                  {page.type === 'journal' ? page.date : '文档'}
                </span>
              </button>
            ))
          ) : (
            <div className="px-3 py-3 text-sm text-gray-400">
              未找到页面
            </div>
          )}
        </div>
      )}
    </div>
  );
}
