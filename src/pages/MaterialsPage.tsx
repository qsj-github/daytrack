import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Plus, GraduationCap, FileText, ArrowLeft, Sparkles } from 'lucide-react';
import { PageCover } from '@/components/PageCover';
import { useMaterialStore } from '@/store/useMaterialStore';
import { useTaskStore } from '@/store/useTaskStore';
import { MaterialCard } from '@/components/MaterialCard';
import { MaterialFilter } from '@/components/MaterialFilter';
import { MaterialFormModal } from '@/components/MaterialFormModal';
import { NoteOrganizer } from '@/components/NoteOrganizer';
import { ROUTES } from '@/constants/routes';
import { type StudyMaterial } from '@/types';

export function MaterialsPage() {
  const navigate = useNavigate();
  const { fetchMaterials, getFilteredMaterials, isLoading, activePathId, learningPaths, fetchLearningPaths } = useMaterialStore();
  const { fetchTags } = useTaskStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<StudyMaterial | null>(null);
  const [showNoteOrganizer, setShowNoteOrganizer] = useState(false);
  const [quickNote, setQuickNote] = useState(() => {
    try {
      return localStorage.getItem('daytrack_knowledge_quicknote') || '';
    } catch {
      return '';
    }
  });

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

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem('daytrack_knowledge_quicknote', quickNote);
      } catch {
        // 存储不可用（隐私模式/配额满）时忽略，避免阻塞渲染
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [quickNote]);

  const filteredMaterials = getFilteredMaterials();

  return (
    <div className="max-w-4xl mx-auto p-8 space-y-6">
      {/* 返回按钮 */}
      <button
        onClick={() => navigate(ROUTES.LEARNING_HUB)}
        className="flex items-center gap-1.5 text-caption-bold transition-colors hover:opacity-70"
        style={{ color: 'var(--color-steel)' }}
      >
        <ArrowLeft size={16} />
        返回学习资源
      </button>

      <PageCover pageKey="materials" title="知识库" subtitle={activePathId ? `路径: ${learningPaths.find(p => p.id === activePathId)?.title ?? ''}` : `${filteredMaterials.length} 份资料`} />

      <div className="flex items-center justify-end">
        <button
          onClick={() => setShowAddModal(true)}
          className="btn-primary"
        >
          <Plus size={16} />
          添加资料
        </button>
      </div>

      {/* 快速笔记区 */}
      <div className="card-base p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <FileText size={14} style={{ color: 'var(--color-stone)' }} />
            <span className="text-body-sm-medium" style={{ color: 'var(--color-ink)' }}>快速笔记</span>
          </div>
          <button
            onClick={() => setShowNoteOrganizer(v => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors hover:bg-[var(--color-surface)]"
            style={{ color: 'var(--color-primary)' }}
            title="AI 整理笔记内容"
          >
            <Sparkles size={13} />
            {showNoteOrganizer ? '收起整理' : 'AI 整理'}
          </button>
        </div>
        <textarea
          value={quickNote}
          onChange={(e) => setQuickNote(e.target.value)}
          placeholder="随时记录学习心得、知识点总结..."
          rows={3}
          className="w-full resize-y rounded-md p-3 text-body-sm focus:outline-none focus:ring-1"
          style={{
            backgroundColor: 'var(--color-canvas)',
            border: '1px solid var(--color-hairline)',
            color: 'var(--color-ink)',
            minHeight: '60px',
          }}
        />
        {showNoteOrganizer && (
          <div className="mt-3 rounded-md p-3" style={{ background: 'var(--color-canvas)', border: '1px solid var(--color-hairline)' }}>
            <NoteOrganizer
              initialContent={quickNote}
              onInsert={(markdown) => setQuickNote(prev => `${prev}${prev ? '\n\n' : ''}${markdown}`)}
            />
          </div>
        )}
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
