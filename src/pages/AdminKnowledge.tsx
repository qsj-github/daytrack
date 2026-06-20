import { useState, useEffect, useCallback } from 'react';
import { api } from '@/services/api';
import toast from 'react-hot-toast';

interface KnowledgeNode {
  id: string;
  label: string;
  subject: string;
  parent_id: string | null;
  children?: KnowledgeNode[];
}

export default function AdminKnowledge() {
  const [tree, setTree] = useState<KnowledgeNode[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({ label: '', subject: '数据结构', parent_id: '' });

  const fetchTree = useCallback(async () => {
    try {
      const data = await api.get<KnowledgeNode[]>('/api/admin/knowledge-tree');
      setTree(data);
    } catch {
      toast.error('加载知识图谱失败');
    }
  }, []);

  useEffect(() => { fetchTree(); }, [fetchTree]);

  const handleUpdate = async (id: string) => {
    if (!newLabel.trim()) return;
    try {
      await api.put(`/api/admin/knowledge-tree/${id}`, { label: newLabel.trim() });
      toast.success('更新成功');
      setEditingId(null);
      fetchTree();
    } catch {
      toast.error('更新失败');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('确定删除此节点？')) return;
    try {
      await api.delete(`/api/admin/knowledge-tree/${id}`);
      toast.success('删除成功');
      fetchTree();
    } catch {
      toast.error('删除失败');
    }
  };

  const handleAdd = async () => {
    if (!addForm.label.trim()) return;
    try {
      await api.post('/api/admin/knowledge-tree', {
        label: addForm.label.trim(),
        subject: addForm.subject,
        parent_id: addForm.parent_id || null,
      });
      toast.success('添加成功');
      setShowAdd(false);
      setAddForm({ label: '', subject: '数据结构', parent_id: '' });
      fetchTree();
    } catch {
      toast.error('添加失败');
    }
  };

  const renderNode = (node: KnowledgeNode, depth = 0) => (
    <div key={node.id} style={{ paddingLeft: depth * 24 }}>
      <div className="flex items-center gap-3 py-2 px-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/30 group">
        <span className="text-gray-400 text-xs font-mono w-8">{node.id}</span>
        {editingId === node.id ? (
          <div className="flex items-center gap-2 flex-1">
            <input
              value={newLabel}
              onChange={e => setNewLabel(e.target.value)}
              className="flex-1 px-2 py-1 text-sm rounded border border-indigo-300 focus:ring-2 focus:ring-indigo-500 outline-none bg-white dark:bg-gray-800"
              autoFocus
              onKeyDown={e => e.key === 'Enter' && handleUpdate(node.id)}
            />
            <button onClick={() => handleUpdate(node.id)} className="text-xs text-green-600 hover:underline">保存</button>
            <button onClick={() => setEditingId(null)} className="text-xs text-gray-400 hover:underline">取消</button>
          </div>
        ) : (
          <>
            <span className="flex-1 text-sm text-gray-800 dark:text-white">{node.label}</span>
            <span className="text-xs text-gray-400">{node.subject}</span>
            <div className="opacity-0 group-hover:opacity-100 flex gap-1 transition-opacity">
              <button onClick={() => { setEditingId(node.id); setNewLabel(node.label); }} className="text-xs text-indigo-600 hover:underline">编辑</button>
              <button onClick={() => handleDelete(node.id)} className="text-xs text-red-500 hover:underline">删除</button>
            </div>
          </>
        )}
      </div>
      {node.children?.map(child => renderNode(child, depth + 1))}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-white">知识图谱管理</h2>
        <button onClick={() => setShowAdd(!showAdd)} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 text-sm font-medium">
          {showAdd ? '取消' : '+ 添加节点'}
        </button>
      </div>

      {showAdd && (
        <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-lg space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input
              placeholder="节点名称"
              value={addForm.label}
              onChange={e => setAddForm(f => ({ ...f, label: e.target.value }))}
              className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
            <select
              value={addForm.subject}
              onChange={e => setAddForm(f => ({ ...f, subject: e.target.value }))}
              className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm"
            >
              <option>数据结构</option>
              <option>计算机组成原理</option>
              <option>操作系统</option>
              <option>计算机网络</option>
            </select>
            <input
              placeholder="父节点 ID（可选）"
              value={addForm.parent_id}
              onChange={e => setAddForm(f => ({ ...f, parent_id: e.target.value }))}
              className="px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
          <button onClick={handleAdd} className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium">
            确认添加
          </button>
        </div>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg p-6 max-h-[70vh] overflow-y-auto">
        {tree.length === 0 ? (
          <p className="text-center text-gray-500 dark:text-gray-400 py-8">暂无数据</p>
        ) : (
          <div className="space-y-1">{tree.map(node => renderNode(node))}</div>
        )}
      </div>
    </div>
  );
}
