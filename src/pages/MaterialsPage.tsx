import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Plus, GraduationCap } from 'lucide-react';
import { useMaterialStore } from '../store/useMaterialStore';
import { useTaskStore } from '../store/useTaskStore';
import { MaterialCard } from '../components/MaterialCard';
import { MaterialFilter } from '../components/MaterialFilter';
import { MaterialFormModal } from '../components/MaterialFormModal';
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
          <h2 className="text-h4" style={{ color: 'var(--color-ink)' }}>学习资料库</h2>
          <p className="text-body-sm mt-1" style={{ color: 'var(--color-steel)' }}>
            {activePathId
              ? `路径: ${learningPaths.find(p => p.id === activePathId)?.title ?? ''}`
              : `${filteredMaterials.length} 份资料`}
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="btn-primary"
        >
          <Plus size={16} />
          添加资料
        </button>
      </div>

      <div className="space-y-4">
          <MaterialFilter />

          {isLoading ? (
            <div className="flex justify-center py-10">
              <div className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />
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
            <div className="card-base flex flex-col items-center justify-center py-20 !border-dashed" style={{ borderWidth: '2px' }}>
              <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4" style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-stone)' }}>
                <GraduationCap size={32} />
              </div>
              <p className="text-body-sm-medium" style={{ color: 'var(--color-slate)' }}>还没有学习资料</p>
              <p className="text-caption mt-1" style={{ color: 'var(--color-steel)' }}>点击上方按钮添加文章或 PDF</p>
            </div>
          )}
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
