/**
 * 管理后台 - 知识节点 CRUD 面板（服务端 knowledge_nodes 表）。
 *
 * 与前端静态知识树（knowledgeGraphService 本地构建）无关：本面板管理的是
 * admin.py /knowledge-tree 四端点承载的服务端内容数据。
 * - 树形展示：按 parent_id 层级渲染，父节点缺失的孤儿行在根层标注（删除不级联）
 * - 新增：subject/node_id/label/父节点/章节；level 随父节点自动推导
 * - 重命名：行内编辑；删除：confirm 后调用（不级联，孤儿行可见可管）
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Pencil, Trash2, Inbox } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '@/services/api';
import type { AdminKnowledgeNodeRow } from '@/types';

const KNOWN_SUBJECTS = ['数据结构', '计算机组成原理', '计算机网络', '操作系统'];

interface TreeNode {
  row: AdminKnowledgeNodeRow;
  children: TreeNode[];
  /** 父节点在本次数据中不存在（删除父节点后的孤儿），根层展示并标注 */
  orphan: boolean;
}

function buildTree(rows: AdminKnowledgeNodeRow[]): TreeNode[] {
  const nodeById = new Map<string, TreeNode>();
  for (const row of rows) {
    nodeById.set(row.id, { row, children: [], orphan: false });
  }
  const roots: TreeNode[] = [];
  for (const row of rows) {
    const node = nodeById.get(row.id);
    if (!node) continue; // 理论不可达（nodeById 由同一 rows 构建），防御跳过
    const parent = row.parent_id ? nodeById.get(row.parent_id) : undefined;
    if (row.parent_id && !parent) {
      // 父节点缺失（删除不级联），挂根层标注
      node.orphan = true;
      roots.push(node);
    } else if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortRec = (list: TreeNode[]) => {
    list.sort((a, b) => a.row.id.localeCompare(b.row.id));
    for (const n of list) sortRec(n.children);
  };
  sortRec(roots);
  return roots;
}

function TreeNodeItem({
  node,
  depth,
  expanded,
  onToggle,
  onRename,
  onDelete,
  onAddChild,
}: {
  node: TreeNode;
  depth: number;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onRename: (row: AdminKnowledgeNodeRow) => void;
  onDelete: (row: AdminKnowledgeNodeRow) => void;
  onAddChild: (row: AdminKnowledgeNodeRow) => void;
}) {
  const hasChildren = node.children.length > 0;
  const isOpen = expanded.has(node.row.id);

  return (
    <div>
      <div
        className="flex items-center gap-2 py-1.5 rounded-md group"
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
      >
        <button
          onClick={() => onToggle(node.row.id)}
          className={`p-0.5 rounded ${hasChildren ? 'hover:bg-[var(--color-hairline-soft)]' : 'invisible'}`}
          aria-label={isOpen ? `收起 ${node.row.label}` : `展开 ${node.row.label}`}
        >
          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <span className="text-caption truncate flex-1" style={{ color: 'var(--color-ink)' }}>
          {node.row.label}
          {node.orphan && (
            <span
              className="ml-1.5 px-1 py-0.5 rounded text-micro"
              style={{ backgroundColor: 'var(--card-tint-rose)', color: 'var(--color-error)' }}
              title="父节点已被删除"
            >
              孤儿
            </span>
          )}
        </span>
        {node.row.chapter && (
          <span className="text-micro px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--card-tint-gray)', color: 'var(--color-slate)' }}>
            {node.row.chapter}
          </span>
        )}
        <span className="text-micro hidden group-hover:inline" style={{ color: 'var(--color-stone)' }}>
          {node.row.id}
        </span>
        {/* 行内操作：悬停显示 */}
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={() => onAddChild(node.row)} className="p-1 rounded hover:bg-[var(--color-hairline-soft)]" aria-label={`在 ${node.row.label} 下新增子节点`} title="新增子节点">
            <Plus size={13} style={{ color: 'var(--color-steel)' }} />
          </button>
          <button onClick={() => onRename(node.row)} className="p-1 rounded hover:bg-[var(--color-hairline-soft)]" aria-label={`重命名 ${node.row.label}`} title="重命名">
            <Pencil size={13} style={{ color: 'var(--color-steel)' }} />
          </button>
          <button onClick={() => onDelete(node.row)} className="p-1 rounded hover:bg-[var(--color-hairline-soft)]" aria-label={`删除 ${node.row.label}`} title="删除">
            <Trash2 size={13} style={{ color: 'var(--color-error)' }} />
          </button>
        </div>
      </div>
      {isOpen && node.children.map(child => (
        <TreeNodeItem
          key={child.row.id}
          node={child}
          depth={depth + 1}
          expanded={expanded}
          onToggle={onToggle}
          onRename={onRename}
          onDelete={onDelete}
          onAddChild={onAddChild}
        />
      ))}
    </div>
  );
}

export function AdminKnowledgePanel() {
  const [rows, setRows] = useState<AdminKnowledgeNodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [subjectFilter, setSubjectFilter] = useState<string>('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // 新增表单
  const [showCreate, setShowCreate] = useState(false);
  const [formSubject, setFormSubject] = useState<string>(KNOWN_SUBJECTS[0] ?? '');
  const [formNodeId, setFormNodeId] = useState('');
  const [formLabel, setFormLabel] = useState('');
  const [formParentId, setFormParentId] = useState<string>('');
  const [formChapter, setFormChapter] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 行内重命名
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameLabel, setRenameLabel] = useState('');

  const reload = useCallback(async (subject: string) => {
    setLoading(true);
    try {
      const list = await api.getKnowledgeTree(subject ? { subject } : {});
      setRows(list);
    } catch {
      setRows([]);
      toast.error('加载知识节点失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(subjectFilter); }, [subjectFilter, reload]);

  const subjects = useMemo(() => {
    const set = new Set<string>(KNOWN_SUBJECTS);
    for (const r of rows) set.add(r.subject);
    return [...set];
  }, [rows]);

  // 树按当前过滤结果构建；subject 过滤由服务端完成（parent_id 引用可能跨过滤窗口，
  // 被过滤掉的父节点会呈孤儿态，属预期——提示用户切回"全部"查看完整层级）
  const tree = useMemo(() => buildTree(rows), [rows]);

  const allSubjectsForForm = useMemo(() => {
    const set = new Set<string>(KNOWN_SUBJECTS);
    for (const r of rows) set.add(r.subject);
    return [...set];
  }, [rows]);

  const parentCandidates = useMemo(
    () => rows.filter(r => r.subject === formSubject),
    [rows, formSubject],
  );

  const toggle = useCallback((id: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNodeId.trim() || !formLabel.trim()) return;
    const parent = parentCandidates.find(p => p.id === formParentId);
    setSubmitting(true);
    try {
      await api.createKnowledgeNode({
        subject: formSubject,
        node_id: formNodeId.trim(),
        label: formLabel.trim(),
        parent_id: formParentId || null,
        level: parent ? parent.level + 1 : 0,
        chapter: formChapter.trim() || null,
      });
      toast.success(`已创建节点 ${formLabel.trim()}`);
      setFormNodeId('');
      setFormLabel('');
      setFormChapter('');
      setFormParentId('');
      setShowCreate(false);
      await reload(subjectFilter);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '创建失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRename = async (row: AdminKnowledgeNodeRow) => {
    const label = renameLabel.trim();
    if (!label || label === row.label) {
      setRenamingId(null);
      return;
    }
    try {
      await api.renameKnowledgeNode(row.id, label);
      toast.success('已重命名');
      setRenamingId(null);
      await reload(subjectFilter);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '重命名失败，请稍后重试');
    }
  };

  const handleDelete = async (row: AdminKnowledgeNodeRow) => {
    if (!window.confirm(`确定删除节点 "${row.label}"（${row.id}）？其子节点将变为孤儿节点`)) return;
    try {
      await api.deleteKnowledgeNode(row.id);
      toast.success(`已删除节点 ${row.label}`);
      await reload(subjectFilter);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败，请稍后重试');
    }
  };

  const startAddChild = (row: AdminKnowledgeNodeRow) => {
    setShowCreate(true);
    setFormSubject(row.subject);
    setFormParentId(row.id);
    setFormNodeId('');
    setFormLabel('');
    setFormChapter(row.chapter ?? '');
  };

  return (
    <div className="space-y-3">
      {/* 工具行：科目过滤 + 新增 */}
      <div className="flex items-center gap-2">
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-2 py-1.5 rounded-md text-caption"
          style={{ border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)', color: 'var(--color-ink)' }}
          aria-label="按科目过滤"
        >
          <option value="">全部科目</option>
          {subjects.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button
          onClick={() => { setShowCreate(v => !v); }}
          className="flex items-center gap-1 px-3 py-1.5 text-caption-bold rounded-md transition-colors"
          style={{ backgroundColor: 'var(--color-primary)', color: '#fff' }}
        >
          <Plus size={13} />
          新增节点
        </button>
        <span className="ml-auto text-caption" style={{ color: 'var(--color-steel)' }}>
          共 {rows.length} 个节点
        </span>
      </div>

      {/* 新增表单 */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="p-4 rounded-xl border space-y-3"
          style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-hairline)' }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-caption-bold block mb-1" style={{ color: 'var(--color-slate)' }}>科目 *</span>
              <select
                value={formSubject}
                onChange={(e) => { setFormSubject(e.target.value); setFormParentId(''); }}
                className="input-field w-full"
                aria-label="新节点科目"
              >
                {allSubjectsForForm.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-caption-bold block mb-1" style={{ color: 'var(--color-slate)' }}>节点 ID *</span>
              <input
                type="text"
                value={formNodeId}
                onChange={(e) => setFormNodeId(e.target.value)}
                placeholder="全局唯一，如 ds-binary-tree"
                required
                className="input-field w-full"
              />
            </label>
            <label className="block">
              <span className="text-caption-bold block mb-1" style={{ color: 'var(--color-slate)' }}>名称 *</span>
              <input
                type="text"
                value={formLabel}
                onChange={(e) => setFormLabel(e.target.value)}
                placeholder="如 二叉树"
                required
                className="input-field w-full"
              />
            </label>
            <label className="block">
              <span className="text-caption-bold block mb-1" style={{ color: 'var(--color-slate)' }}>父节点</span>
              <select
                value={formParentId}
                onChange={(e) => setFormParentId(e.target.value)}
                className="input-field w-full"
                aria-label="新节点父节点"
              >
                <option value="">（根节点）</option>
                {parentCandidates.map(p => (
                  <option key={p.id} value={p.id}>{'　'.repeat(p.level)}{p.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-caption-bold block mb-1" style={{ color: 'var(--color-slate)' }}>章节（可选）</span>
              <input
                type="text"
                value={formChapter}
                onChange={(e) => setFormChapter(e.target.value)}
                placeholder="如 第 2 章"
                className="input-field w-full"
              />
            </label>
            <div className="flex items-end">
              <span className="text-caption" style={{ color: 'var(--color-steel)' }}>
                层级：{formParentId ? (parentCandidates.find(p => p.id === formParentId)?.level ?? -1) + 1 : 0}
              </span>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">取消</button>
            <button type="submit" disabled={submitting} className="btn-primary disabled:opacity-50">
              {submitting ? '创建中…' : '创建'}
            </button>
          </div>
        </form>
      )}

      {/* 树形列表 */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-10 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--color-hairline-soft)' }} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center py-20 rounded-xl border"
          style={{ borderColor: 'var(--color-hairline)' }}
        >
          <Inbox size={48} style={{ color: 'var(--color-steel)' }} />
          <p className="mt-3" style={{ color: 'var(--color-steel)' }}>
            {subjectFilter ? '该科目暂无知识节点' : '暂无知识节点'}
          </p>
        </div>
      ) : (
        <div
          className="p-3 rounded-xl border"
          style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-hairline)' }}
        >
          {tree.map(node => (
            <TreeNodeItem
              key={node.row.id}
              node={node}
              depth={0}
              expanded={expanded}
              onToggle={toggle}
              onRename={(row) => { setRenamingId(row.id); setRenameLabel(row.label); }}
              onDelete={handleDelete}
              onAddChild={startAddChild}
            />
          ))}
        </div>
      )}

      {/* 行内重命名输入框（挂面板级，避免树行重渲染丢焦点问题） */}
      {renamingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}>
          <div className="card-base w-full max-w-sm !p-5 space-y-3">
            <h3 className="text-body-md-medium" style={{ color: 'var(--color-ink)' }}>重命名节点</h3>
            <input
              type="text"
              value={renameLabel}
              onChange={(e) => setRenameLabel(e.target.value)}
              onKeyDown={(e) => {
                const target = rows.find(r => r.id === renamingId);
                if (e.key === 'Enter' && target) void handleRename(target);
                if (e.key === 'Escape') setRenamingId(null);
              }}
              autoFocus
              className="input-field w-full"
              aria-label="新名称"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setRenamingId(null)} className="btn-secondary">取消</button>
              <button
                onClick={() => { const row = rows.find(r => r.id === renamingId); if (row) void handleRename(row); }}
                className="btn-primary"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
