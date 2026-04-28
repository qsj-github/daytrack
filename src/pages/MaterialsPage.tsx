import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Plus, GraduationCap } from 'lucide-react';
import { useMaterialStore } from '../store/useMaterialStore';
import { useTaskStore } from '../store/useTaskStore';
import { MaterialCard } from '../components/MaterialCard';
import { MaterialFilter } from '../components/MaterialFilter';
import { MaterialFormModal } from '../components/MaterialFormModal';
import { LearningPathView } from '../components/LearningPathView';
import { type StudyMaterial } from '../types';

export function MaterialsPage() {
  const { fetchMaterials, getFilteredMaterials, isLoading, activePathId, learningPaths, fetchLearningPaths } = useMaterialStore();
  const { fetchTags } = useTaskStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<StudyMaterial | null>(null);

  useEffect(() => {
    fetchMaterials();
    fetchTags();
    fetchLearningPaths();
  }, [fetchMaterials, fetchTags, fetchLearningPaths]);

  useEffect(() => {
    if (searchParams.get('action') === 'add') {
      setShowAddModal(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const filteredMaterials = getFilteredMaterials();

  return (
    <div className="max-w-4xl mx-auto p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">学习资料库</h2>
          <p className="text-sm text-gray-400 mt-1">
            {activePathId
              ? `路径: ${learningPaths.find(p => p.id === activePathId)?.title ?? ''}`
              : `${filteredMaterials.length} 份资料`}
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-all hover:scale-105"
        >
          <Plus size={16} />
          添加资料
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* 左侧：学习路径 */}
        <aside className="lg:col-span-1 space-y-4">
          <h3 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">学习路径</h3>
          <LearningPathView />
        </aside>

        {/* 右侧：资料列表 */}
        <main className="lg:col-span-2 space-y-4">
          <MaterialFilter />

          {isLoading ? (
            <div className="flex justify-center py-10">
              <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filteredMaterials.length > 0 ? (
            <div className="space-y-3">
              {filteredMaterials.map(m => (
                <MaterialCard
                  key={m.id}
                  material={m}
                  onEdit={setEditingMaterial}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 bg-white/50 dark:bg-gray-900/50 rounded-3xl border-2 border-dashed border-gray-200 dark:border-gray-800">
              <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-600 mb-4">
                <GraduationCap size={32} />
              </div>
              <p className="text-gray-500 dark:text-gray-400 font-bold">还没有学习资料</p>
              <p className="text-gray-400 dark:text-gray-600 text-xs mt-1">点击上方按钮添加文章或 PDF</p>
            </div>
          )}
        </main>
      </div>

      {/* 添加资料弹窗 */}
      {showAddModal && (
        <MaterialFormModal
          material={null}
          learningPathId={activePathId}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {/* 编辑资料弹窗 */}
      {editingMaterial && (
        <MaterialFormModal
          material={editingMaterial}
          learningPathId={editingMaterial.learningPathId}
          onClose={() => setEditingMaterial(null)}
        />
      )}
    </div>
  );
}
