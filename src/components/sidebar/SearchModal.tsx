import { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, FileText } from 'lucide-react';
import { usePageStore } from '@/store/usePageStore';

const SEARCH_HISTORY_KEY = 'daytrack_search_history';
const MAX_HISTORY_ITEMS = 8;

function getSearchHistory(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveSearchToHistory(query: string) {
  const trimmed = query.trim();
  if (!trimmed) return;
  const history = getSearchHistory().filter(item => item !== trimmed);
  history.unshift(trimmed);
  localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY_ITEMS)));
}

function clearSearchHistory() {
  localStorage.removeItem(SEARCH_HISTORY_KEY);
}

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function SearchModal({ open, onClose }: SearchModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHistory, setSearchHistory] = useState<string[]>(getSearchHistory());
  const { searchPages } = usePageStore();
  const navigate = useNavigate();

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return searchPages(searchQuery);
  }, [searchQuery, searchPages]);

  const close = useCallback(() => {
    onClose();
    setSearchQuery('');
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, close]);

  if (!open) return null;

  const handleSelectPage = (pageId: string) => {
    if (searchQuery.trim()) {
      saveSearchToHistory(searchQuery);
      setSearchHistory(getSearchHistory());
    }
    navigate(`/doc/${pageId}`);
    close();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      saveSearchToHistory(searchQuery);
      setSearchHistory(getSearchHistory());
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 z-50 flex items-start justify-center pt-[15vh]">
      <div className="card-base w-full max-w-lg mx-4 !p-0 overflow-hidden" style={{ boxShadow: 'var(--shadow-modal)' }}>
        {/* Input */}
        <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid var(--color-hairline)' }}>
          <Search size={16} style={{ color: 'var(--color-steel)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索页面..."
            className="flex-1 bg-transparent border-none outline-none text-body-md"
            style={{ color: 'var(--color-ink)' }}
            autoFocus
          />
          <button
            onClick={close}
            className="p-1 rounded-sm hover:bg-[var(--color-surface)]"
            style={{ color: 'var(--color-steel)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-80 overflow-y-auto">
          {/* Search history */}
          {!searchQuery.trim() && searchHistory.length > 0 && (
            <div className="p-2">
              <div className="flex items-center justify-between px-2 py-1">
                <span className="text-micro" style={{ color: 'var(--color-steel)' }}>最近搜索</span>
                <button
                  onClick={() => {
                    clearSearchHistory();
                    setSearchHistory([]);
                  }}
                  className="text-micro hover:text-[var(--color-ink)]"
                  style={{ color: 'var(--color-steel)' }}
                >
                  清空
                </button>
              </div>
              <div className="flex flex-wrap gap-1 px-2">
                {searchHistory.map((item, index) => (
                  <button
                    key={index}
                    onClick={() => setSearchQuery(item)}
                    className="px-2 py-1 rounded-sm text-caption transition-colors hover:opacity-80"
                    style={{ backgroundColor: 'var(--color-surface)', color: 'var(--color-charcoal)' }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Search results */}
          {searchResults.length > 0 ? (
            searchResults.map(page => (
              <div
                key={page.id}
                onClick={() => handleSelectPage(page.id)}
                className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-[var(--color-surface)] transition-colors"
                style={{ borderBottom: '1px solid var(--color-hairline-soft)' }}
              >
                <FileText size={14} style={{ color: 'var(--color-stone)' }} />
                <div className="flex-1">
                  <p className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>
                    {page.title}
                  </p>
                  <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
                    文档
                  </p>
                </div>
              </div>
            ))
          ) : searchQuery.trim() ? (
            <div className="p-8 text-center text-caption" style={{ color: 'var(--color-steel)' }}>
              未找到匹配的页面
            </div>
          ) : !searchHistory.length ? (
            <div className="p-8 text-center text-caption" style={{ color: 'var(--color-steel)' }}>
              输入关键词搜索页面
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
