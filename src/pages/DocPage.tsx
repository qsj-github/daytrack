import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ChevronLeft, Trash2, Link2, Download } from 'lucide-react';
import { usePageStore } from '@/store/usePageStore';
import { useTaskStore } from '@/store/useTaskStore';
import { BlockEditor } from '@/components/BlockEditor';

export function DocPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { pages, loadPageContent, savePageContent, updatePage, deletePage } = usePageStore();
  const { tasks } = useTaskStore();
  const [title, setTitle] = useState('');
  const [blocks, setBlocks] = useState<object[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const page = pages.find(p => p.id === id);
  const associatedTask = page?.taskId ? tasks.find(t => t.id === page.taskId) : null;

  useEffect(() => {
    if (id) {
      loadPageContent(id).then(content => {
        setBlocks(content);
      });
    }
  }, [id, loadPageContent]);

  useEffect(() => {
    if (page) {
      setTitle(page.title);
    }
  }, [page]);

  // 自动保存标题
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (page && title !== page.title && title.trim()) {
        await updatePage(page.id, { title: title.trim() });
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [title, page, updatePage]);

  // 自动保存内容
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (id && blocks.length > 0) {
        setIsSaving(true);
        await savePageContent(id, blocks);
        setIsSaving(false);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [blocks, id, savePageContent]);

  const handleDelete = async () => {
    if (!page || !showDeleteConfirm) return;

    await deletePage(page.id);
    navigate('/');
  };

  const blocksToMarkdown = (blocks: object[]): string => {
    return blocks.map((block) => {
      const b = block as { type?: string; props?: { level?: number; checked?: boolean }; content?: { text?: string }[] };
      if (b.type === 'heading') {
        const level = b.props?.level || 1;
        const prefix = '#'.repeat(level);
        return `${prefix} ${b.content?.[0]?.text || ''}`;
      }
      if (b.type === 'paragraph') {
        return b.content?.[0]?.text || '';
      }
      if (b.type === 'bulletListItem') {
        return `- ${b.content?.[0]?.text || ''}`;
      }
      if (b.type === 'checkListItem') {
        const checked = b.props?.checked ? 'x' : ' ';
        return `- [${checked}] ${b.content?.[0]?.text || ''}`;
      }
      return '';
    }).filter(line => line !== '').join('\n\n');
  };

  const blocksToHtml = (blocks: object[]): string => {
    const markdown = blocksToMarkdown(blocks);
    const lines = markdown.split('\n\n');
    let html = '';
    lines.forEach(line => {
      if (line.startsWith('# ')) {
        html += `<h1>${line.slice(2)}</h1>\n`;
      } else if (line.startsWith('## ')) {
        html += `<h2>${line.slice(3)}</h2>\n`;
      } else if (line.startsWith('### ')) {
        html += `<h3>${line.slice(4)}</h3>\n`;
      } else if (line.startsWith('- [x] ')) {
        html += `<div><input type="checkbox" checked disabled> ${line.slice(6)}</div>\n`;
      } else if (line.startsWith('- [ ] ')) {
        html += `<div><input type="checkbox" disabled> ${line.slice(6)}</div>\n`;
      } else if (line.startsWith('- ')) {
        html += `<li>${line.slice(2)}</li>\n`;
      } else {
        html += `<p>${line}</p>\n`;
      }
    });
    return `<!DOCTYPE html>\n<html>\n<head>\n<meta charset="UTF-8">\n<title>${title || '笔记'}</title>\n<style>body{font-family:sans-serif;max-width:800px;margin:0 auto;padding:20px;line-height:1.6;} h1,h2,h3{margin-top:1.5em;} li{margin-left:1em;}</style>\n</head>\n<body>\n${html}</body>\n</html>`;
  };

  const handleExport = (format: 'markdown' | 'html') => {
    const content = format === 'markdown' ? blocksToMarkdown(blocks) : blocksToHtml(blocks);
    const blob = new Blob([content], { type: format === 'markdown' ? 'text/markdown' : 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title || '笔记'}.${format === 'markdown' ? 'md' : 'html'}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // 获取面包屑路径
  const getBreadcrumbs = () => {
    if (!page) return [];
    const crumbs = [page];
    let current = page;
    while (current.parentId) {
      const parent = pages.find(p => p.id === current.parentId);
      if (parent) {
        crumbs.unshift(parent);
        current = parent;
      } else {
        break;
      }
    }
    return crumbs;
  };

  const breadcrumbs = getBreadcrumbs();

  if (!page) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-gray-400">页面不存在</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* 顶部工具栏 */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-3">
          {/* 面包屑导航 */}
          {breadcrumbs.length > 1 && (
            <div className="flex items-center gap-1 text-sm text-gray-400">
              {breadcrumbs.slice(0, -1).map((crumb, _idx) => (
                <span key={crumb.id} className="flex items-center gap-1">
                  <button
                    onClick={() => navigate(`/doc/${crumb.id}`)}
                    className="hover:text-primary-600"
                  >
                    {crumb.title}
                  </button>
                  <ChevronLeft size={14} className="rotate-180" />
                </span>
              ))}
            </div>
          )}

          {/* 标题输入 */}
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="无标题"
            className="text-xl font-bold bg-transparent border-none outline-none text-gray-900 dark:text-gray-100 placeholder-gray-300"
          />
        </div>

        <div className="flex items-center gap-3">
          {isSaving && (
            <span className="text-xs text-gray-400 animate-pulse">保存中...</span>
          )}

          {/* 关联任务 */}
          {associatedTask && (
            <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
              <Link2 size={14} />
              <span className="truncate max-w-[150px]">{associatedTask.title}</span>
            </div>
          )}

          {/* 任务选择下拉框 */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">关联任务</label>
            <select
              value={page?.taskId || ''}
              onChange={async (e) => {
                if (page) {
                  await updatePage(page.id, { taskId: e.target.value || null });
                }
              }}
              className="px-2 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">无关联任务</option>
              {tasks.map(task => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
          </div>

          {/* 删除按钮 */}
          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
            title="删除页面"
          >
            <Trash2 size={18} />
          </button>

          {/* 导出按钮 */}
          <div className="relative group">
            <button
              className="p-2 text-gray-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-lg transition-colors"
              title="导出笔记"
            >
              <Download size={18} />
            </button>
            <div className="absolute right-0 top-full mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10">
              <button
                onClick={() => handleExport('markdown')}
                className="block w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 rounded-t-lg"
              >
                导出为 Markdown
              </button>
              <button
                onClick={() => handleExport('html')}
                className="block w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 rounded-b-lg"
              >
                导出为 HTML
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 编辑器 */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-3xl mx-auto">
          <BlockEditor
            content={blocks}
            onChange={setBlocks}
            editable={true}
          />
        </div>
      </div>

      {/* 删除确认弹窗 */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-900 rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">
              确认删除
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
              确定要删除「{page.title}」吗？此操作无法撤销。
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleDelete}
                className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
