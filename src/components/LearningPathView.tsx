import { useState, useEffect } from 'react';
import { Plus, FolderOpen, ChevronRight, Trash2, X, GripVertical } from 'lucide-react';
import { useMaterialStore } from '../store/useMaterialStore';
import { useXPStore } from '../store/useXPStore';
import { type LearningPath } from '../types';

export function LearningPathView() {
  const {
    learningPaths, activePathId,
    fetchLearningPaths, addLearningPath, deleteLearningPath,
    setActivePathId, getPathMaterials, getPathProgress, updateMaterial,
  } = useMaterialStore();
  const { addXP, fetchProfile } = useXPStore();

  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  useEffect(() => {
    fetchLearningPaths();
  }, [fetchLearningPaths]);

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    await addLearningPath({ title: newTitle.trim(), description: newDesc.trim(), tags: [] });
    setNewTitle('');
    setNewDesc('');
    setShowCreate(false);
  };

  const pathMaterials = activePathId ? getPathMaterials(activePathId) : [];
  const progress = activePathId ? getPathProgress(activePathId) : 0;

  if (learningPaths.length === 0 && !showCreate) {
    return (
      <div className="space-y-3">
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-3 w-full text-left text-sm font-medium text-gray-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-2xl transition-all"
        >
          <FolderOpen size={16} />
          创建学习路径
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* 路径列表 */}
      {learningPaths.map(path => (
        <div key={path.id} className="space-y-2">
          <div
            onClick={() => setActivePathId(activePathId === path.id ? null : path.id)}
            className={`flex items-center gap-2 px-3 py-2.5 rounded-xl cursor-pointer transition-all ${
              activePathId === path.id
                ? 'bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800'
                : 'bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 border border-transparent'
            }`}
          >
            <FolderOpen size={16} className={activePathId === path.id ? 'text-primary-600' : 'text-gray-400'} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">{path.title}</p>
              {path.description && (
                <p className="text-xs text-gray-400 truncate">{path.description}</p>
              )}
            </div>
            {activePathId === path.id && (
              <span className="text-xs font-mono text-primary-600">{progress}%</span>
            )}
            <ChevronRight size={14} className={`text-gray-400 transition-transform ${activePathId === path.id ? 'rotate-90' : ''}`} />
          </div>

          {/* 路径内资料列表 */}
          {activePathId === path.id && (
            <div className="ml-4 space-y-1">
              {pathMaterials.length === 0 ? (
                <p className="text-xs text-gray-400 py-2 pl-2">路径内暂无资料，添加资料时选择此路径</p>
              ) : (
                pathMaterials.map((m, idx) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 group text-sm"
                  >
                    <GripVertical size={12} className="text-gray-300" />
                    <span className="text-xs text-gray-400 w-5">{idx + 1}.</span>
                    <span className={`flex-1 truncate ${m.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-700 dark:text-gray-300'}`}>
                      {m.title}
                    </span>
                    <span className={`w-2 h-2 rounded-full ${
                      m.status === 'completed' ? 'bg-green-500' :
                      m.status === 'in-progress' ? 'bg-blue-500' : 'bg-gray-300'
                    }`} />
                    <button
                      onClick={async () => {
                        const newStatus = m.status === 'completed' ? 'not-started' : 'completed';
                        await updateMaterial(m.id, { status: newStatus });
                        if (newStatus === 'completed' && path.id) {
                          const pathMats = getPathMaterials(path.id);
                          const allDone = pathMats.every(
                            (mat) => mat.id === m.id ? true : mat.status === 'completed'
                          );
                          if (allDone) {
                            await addXP('path-complete', 200, `完成学习路径 ${path.title}`);
                            await fetchProfile();
                          }
                        }
                      }}
                      className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-green-500"
                      title={m.status === 'completed' ? '标记未完成' : '标记已完成'}
                    >
                      {m.status === 'completed' ? '✓' : '○'}
                    </button>
                  </div>
                ))
              )}

              {/* 删除路径 */}
              <div className="flex items-center justify-between pl-2 pt-1">
                <button
                  onClick={() => {
                    if (deleteConfirm === path.id) {
                      deleteLearningPath(path.id);
                      setActivePathId(null);
                      setDeleteConfirm(null);
                    } else {
                      setDeleteConfirm(path.id);
                      setTimeout(() => setDeleteConfirm(null), 3000);
                    }
                  }}
                  className="text-xs text-gray-400 hover:text-red-500 transition-colors"
                >
                  {deleteConfirm === path.id ? '确认删除路径?' : '删除路径'}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      {/* 创建新路径 */}
      {showCreate ? (
        <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3 space-y-2 border border-gray-200 dark:border-gray-700">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="路径名称"
            className="w-full px-3 py-1.5 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            autoFocus
          />
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="简短描述（可选）"
            className="w-full px-3 py-1.5 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => { setShowCreate(false); setNewTitle(''); setNewDesc(''); }}
              className="px-3 py-1 text-xs text-gray-500 hover:text-gray-700"
            >
              取消
            </button>
            <button
              onClick={handleCreate}
              className="px-3 py-1 text-xs bg-primary-600 text-white rounded-lg hover:bg-primary-700"
            >
              创建
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-3 py-2 w-full text-left text-sm text-gray-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-xl transition-all"
        >
          <Plus size={14} />
          新建学习路径
        </button>
      )}
    </div>
  );
}
