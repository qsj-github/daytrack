import { useEffect } from 'react';
import { BookOpen, ChevronRight, ArrowLeft } from 'lucide-react';
import { useKnowledgeStore } from '../store/useKnowledgeStore';
import { SubjectTabs } from '../components/knowledge/SubjectTabs';
import { KnowledgeSidebar } from '../components/knowledge/KnowledgeSidebar';
import { KnowledgeContent } from '../components/knowledge/KnowledgeContent';
import type { ExamCategory } from '../data/categories';

const SUBJECT_GRADIENTS: Record<string, string> = {
  'data-structure': 'from-blue-500 to-cyan-500',
  'operating-system': 'from-purple-500 to-pink-500',
  'computer-organization': 'from-orange-500 to-red-500',
  'computer-network': 'from-green-500 to-teal-500',
  'cs-quantitative': 'from-rose-500 to-pink-500',
  'cs-verbal': 'from-violet-500 to-purple-500',
  'cs-judgment': 'from-teal-500 to-emerald-500',
  'cs-data-analysis': 'from-sky-500 to-blue-500',
  'cs-common-sense': 'from-amber-500 to-yellow-500',
  'cs-essay-writing': 'from-indigo-500 to-violet-500',
};

function CategoryCard({
  category,
  onClick,
}: {
  category: ExamCategory;
  onClick: () => void;
}) {
  const totalSubjects = category.groups.reduce((sum, g) => sum + g.subjects.length, 0);

  return (
    <button
      onClick={onClick}
      className="card-base text-left cursor-pointer overflow-hidden"
      style={{ padding: '0' }}
    >
      <div className="h-1" style={{ backgroundColor: 'var(--color-primary)' }} />
      <div style={{ padding: '20px' }}>
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-md flex items-center justify-center text-xl" style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}>
            {category.icon}
          </div>
          <div>
            <h3 className="text-body-md-medium" style={{ color: 'var(--color-ink)' }}>{category.name}</h3>
            <p className="text-caption mt-0.5" style={{ color: 'var(--color-steel)' }}>{category.description}</p>
          </div>
        </div>

        <div className="space-y-1.5">
          {category.groups.map(group => (
            <div key={group.id} className="flex items-center gap-2">
              <div className="flex -space-x-1">
                {group.subjects.slice(0, 3).map(s => (
                  <span key={s.id} className="text-xs">{s.icon}</span>
                ))}
              </div>
              <span className="text-caption truncate" style={{ color: 'var(--color-slate)' }}>{group.name}</span>
            </div>
          ))}
        </div>

        <div className="mt-3 pt-3 flex items-center justify-between" style={{ borderTop: '1px solid var(--color-hairline)' }}>
          <span className="text-micro" style={{ color: 'var(--color-stone)' }}>{category.groups.length} 个学科组 · {totalSubjects} 个科目</span>
          <ChevronRight size={14} style={{ color: 'var(--color-stone)' }} />
        </div>
      </div>
    </button>
  );
}

export function KnowledgePage() {
  const {
    categories, selectedCategory,
    subjects, selectedSubject, textbook, selectedPoint,
    chapterTitle, sectionTitle, isLoading,
    initCategories, selectCategory, clearCategory,
    selectSubject, selectPoint,
  } = useKnowledgeStore();

  useEffect(() => {
    initCategories();
  }, [initCategories]);

  const chapters = textbook?.chapters || [];

  if (!selectedCategory) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-8 pt-8 pb-4">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-md flex items-center justify-center" style={{ backgroundColor: 'var(--color-primary)' }}>
              <BookOpen size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-h3" style={{ color: 'var(--color-ink)' }}>知识库</h1>
              <p className="text-body-sm mt-0.5" style={{ color: 'var(--color-steel)' }}>选择考试类型，开始系统学习</p>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-8 pb-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-w-5xl">
            {categories.map(category => (
              <CategoryCard
                key={category.id}
                category={category}
                onClick={() => selectCategory(category.id)}
              />
            ))}

            <div
              className="card-base flex flex-col items-center justify-center py-10 opacity-60 cursor-not-allowed"
              style={{ borderStyle: 'dashed' }}
            >
              <div className="w-12 h-12 rounded-md flex items-center justify-center text-2xl mb-2" style={{ backgroundColor: 'var(--color-hairline-soft)', color: 'var(--color-stone)' }}>
                ➕
              </div>
              <p className="text-body-sm-medium" style={{ color: 'var(--color-steel)' }}>更多考试类型</p>
              <p className="text-caption mt-0.5" style={{ color: 'var(--color-muted)' }}>即将支持更多分类</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-8 pt-6 pb-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <button
              onClick={clearCategory}
              className="p-1.5 rounded-md transition-colors"
              style={{ color: 'var(--color-steel)' }}
              title="返回分类选择"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="flex items-center gap-1.5 text-caption" style={{ color: 'var(--color-steel)' }}>
              <button onClick={clearCategory} className="font-semibold" style={{ color: 'var(--color-primary)' }}>知识库</button>
              <ChevronRight size={10} />
              <span style={{ color: 'var(--color-charcoal)' }}>{selectedCategory.name}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-md flex items-center justify-center text-xl" style={{ backgroundColor: 'var(--card-tint-lavender)', color: 'var(--color-primary)' }}>
            {selectedCategory.icon}
          </div>
          <div>
            <h1 className="text-h3" style={{ color: 'var(--color-ink)' }}>{selectedCategory.name}知识库</h1>
            <p className="text-body-sm mt-0.5" style={{ color: 'var(--color-steel)' }}>{selectedCategory.description}</p>
          </div>
        </div>

        <SubjectTabs
          subjects={subjects}
          selected={selectedSubject}
          onSelect={(id) => selectSubject(id)}
          gradientMap={SUBJECT_GRADIENTS}
        />
      </div>

      <div className="flex-1 flex gap-3 min-h-0 px-8 pb-4">
        <KnowledgeSidebar
          chapters={chapters}
          selectedPointId={selectedPoint?.id || null}
          onSelectPoint={selectPoint}
        />
        <KnowledgeContent
          textbook={textbook}
          selectedPoint={selectedPoint}
          chapterTitle={chapterTitle}
          sectionTitle={sectionTitle}
        />
      </div>
    </div>
  );
}
