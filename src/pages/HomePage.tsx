import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, BarChart3, Zap, Brain, ChevronRight,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useStudyProgressStore } from '@/store/useStudyProgressStore';
import { getAvailableChapters, getTextbookQuestions, preloadExamCounts } from '@/data/questions';
import { TEXTBOOK_SUBJECTS, EXAM_SUBJECTS, EXAM_CATEGORIES, type ExamEntry } from '@/data/questions/subjectsConfig';
import type { SubjectProgress } from '@/types';
import { SubjectCard } from '@/components/SubjectCard';
import { ChapterList } from '@/components/ChapterList';
import { ExamPaperCard } from '@/components/ExamPaperCard';
import { ExamStartModal } from '@/components/ExamStartModal';

// ──────────────────── Tab 定义 ────────────────────

type TabKey = 'subjects' | 'exams' | 'breakthrough';

interface TabDef {
  key: TabKey;
  label: string;
  desc: string;
  icon: React.ReactNode;
  gradient: string;
}

const TABS: TabDef[] = [
  { key: 'subjects', label: '科目练习', desc: '按章节系统刷题', icon: <BookOpen size={20} />, gradient: 'from-blue-500 to-indigo-600' },
  { key: 'exams', label: '历年真题', desc: '历年真题模拟练习', icon: <BarChart3 size={20} />, gradient: 'from-emerald-500 to-teal-600' },
  { key: 'breakthrough', label: '专项突破', desc: 'AI 定制补弱方案', icon: <Zap size={20} />, gradient: 'from-orange-500 to-amber-600' },
];

// ──────────────────── 主页 ────────────────────

export function HomePage() {
  const navigate = useNavigate();
  const store = usePracticeStore();
  const progressStore = useStudyProgressStore();

  const [activeTab, setActiveTab] = useState<TabKey>('subjects');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [examCounts, setExamCounts] = useState<Record<string, number>>({});
  const [examStartModal, setExamStartModal] = useState<{ exam: ExamEntry; questionCount: number } | null>(null);

  // 初始化
  useEffect(() => {
    progressStore.fetchAll();
    const all = TEXTBOOK_SUBJECTS.map((s) => ({ id: s.id, name: s.name }));
    const first = all[0];
    if (all.length > 0 && first && !selectedSubject) {
      setSelectedSubject(first.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 加载真题题数（只加载真题 JSON，不阻塞教材数据）
  useEffect(() => {
    preloadExamCounts().then(setExamCounts);
  }, []);

  // 科目列表
  const subjects = TEXTBOOK_SUBJECTS.map((s) => ({ id: s.id, name: s.name }));

  // 当前选中科目的数据
  const chapters = selectedSubject ? getAvailableChapters(selectedSubject) : [];
  const progress = progressStore.getProgress(selectedSubject);
  const currentRound = progress?.currentRound || 'round1';
  const completedChapters = progress?.chaptersCompleted || [];
  const completedCount = chapters.filter((ch) =>
    completedChapters.includes(ch)
  ).length;

  // 真题数据（包含分类信息）
  const examsWithCategory = EXAM_SUBJECTS.map((e) => ({
    id: e.id,
    name: e.name,
    year: e.year,
    category: e.category || '408',
  }));

  // 章节题数
  const chapterQuestionsCount = useCallback(
    (ch: string) => getTextbookQuestions(selectedSubject, ch).length,
    [selectedSubject]
  );

  // ──────────────────── 渲染 ────────────────────

  return (
    <>
      <div className="max-w-6xl mx-auto p-6 md:p-8 space-y-6">
        {/* 顶部简洁横幅 */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Brain size={20} className="text-primary-500" />
              智能刷题中心
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              2025 考研 408 · 每天进步一点点
            </p>
          </div>
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 transition-colors"
          >
            学习数据 <ChevronRight size={12} />
          </button>
        </div>

        {/* 横向卡片入口 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'relative flex items-center gap-3 p-4 rounded-xl border-2 transition-all duration-200 text-left group',
                activeTab === tab.key
                  ? 'border-primary-400 bg-primary-50/80 dark:bg-primary-900/20 dark:border-primary-500 shadow-sm'
                  : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 hover:shadow-sm'
              )}
            >
              <div className={cn(
                'w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0 bg-gradient-to-br transition-transform',
                tab.gradient,
                activeTab === tab.key ? 'scale-105' : 'group-hover:scale-105'
              )}>
                {tab.icon}
              </div>
              <div className="min-w-0">
                <div className={cn(
                  'text-sm font-bold',
                  activeTab === tab.key
                    ? 'text-primary-700 dark:text-primary-300'
                    : 'text-gray-900 dark:text-gray-100'
                )}>
                  {tab.label}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">{tab.desc}</div>
              </div>
              {activeTab === tab.key && (
                <div className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-primary-500" />
              )}
            </button>
          ))}
        </div>

        {/* 内容区 */}
        <div className="relative">
          <div key={activeTab} className="animate-tab-fade-in">
            {activeTab === 'subjects' && (
              <div className="flex gap-4">
                {/* 左栏：章节目录 */}
                {selectedSubject && (
                  <div className="w-64 shrink-0">
                    <ChapterList
                      chapters={chapters}
                      completedChapters={completedChapters}
                      completedCount={completedCount}
                      totalChapters={chapters.length}
                      currentRound={currentRound}
                      getQuestionCount={chapterQuestionsCount}
                      onStartRound2={() => progressStore.startRound2(selectedSubject)}
                      onStartChapter={async (ch) => {
                        await store.startChapterPractice(selectedSubject, ch);
                        if (usePracticeStore.getState().mode === 'chapter') navigate('/practice');
                      }}
                    />
                  </div>
                )}
                {/* 中右栏：科目卡片 */}
                <div className="flex-1 min-w-0">
                  <SubjectsTab
                    subjects={subjects}
                    selectedSubject={selectedSubject}
                    onSelectSubject={setSelectedSubject}
                    progressStore={progressStore}
                  />
                </div>
              </div>
            )}
            {activeTab === 'exams' && (
              <ExamsTab
                exams={examsWithCategory}
                examCounts={examCounts}
                onStartExam={(examId) => {
                  const examEntry = EXAM_SUBJECTS.find((e) => e.id === examId);
                  if (examEntry) {
                    setExamStartModal({ exam: examEntry, questionCount: examCounts[examId] ?? 0 });
                  }
                }}
              />
            )}
            {activeTab === 'breakthrough' && (
              <BreakthroughTab onNavigate={() => navigate('/breakthrough')} />
            )}
          </div>
        </div>
      </div>

      {/* 考试入场确认弹窗 */}
      <ExamStartModal
        isOpen={!!examStartModal}
        examName={examStartModal?.exam.name ?? ''}
        questionCount={examStartModal?.questionCount ?? 0}
        timeLimit={examStartModal?.exam.timeLimit ?? 180}
        onConfirm={async () => {
          if (examStartModal) {
            const ok = await store.startExamPaperPractice(examStartModal.exam.id, examStartModal.exam.timeLimit);
            if (ok) {
              setExamStartModal(null);
              navigate('/practice');
            } else {
              alert('加载真题数据失败，请稍后重试');
            }
          }
        }}
        onCancel={() => setExamStartModal(null)}
      />
    </>
  );
}

// ──────────────────── Tab 内容组件 ────────────────────

/** 科目练习 Tab */
function SubjectsTab({
  subjects,
  selectedSubject,
  onSelectSubject,
  progressStore,
}: {
  subjects: { id: string; name: string }[];
  selectedSubject: string;
  onSelectSubject: (id: string) => void;
  progressStore: { getProgress: (subject: string) => SubjectProgress | undefined };
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {subjects.map((s) => {
        const p = progressStore.getProgress(s.id);
        const chs = getAvailableChapters(s.id);
        const t = chs.length;
        const c = chs.filter((ch) => p?.chaptersCompleted?.includes(ch)).length;
        const pct = t > 0 ? Math.round((c / t) * 100) : 0;

        return (
          <SubjectCard
            key={s.id}
            id={s.id}
            name={s.name}
            completedCount={c}
            totalChapters={t}
            percent={pct}
            currentRound={p?.currentRound || 'round1'}
            isSelected={selectedSubject === s.id}
            onClick={() => onSelectSubject(s.id)}
          />
        );
      })}
    </div>
  );
}

/** 历年真题 Tab */
function ExamsTab({
  exams,
  examCounts,
  onStartExam,
}: {
  exams: { id: string; name: string; year: number; category: string }[];
  examCounts: Record<string, number>;
  onStartExam: (examId: string) => void;
}) {
  const [activeCategory, setActiveCategory] = useState<string>(EXAM_CATEGORIES[0]?.id || '');

  // 按分类筛选并按年份倒序
  const filteredExams = exams
    .filter((e) => e.category === activeCategory)
    .sort((a, b) => b.year - a.year);

  // 统计每个分类的试卷数量
  const categoryCounts = EXAM_CATEGORIES.map((cat) => ({
    ...cat,
    count: exams.filter((e) => e.category === cat.id).length,
  }));

  if (exams.length === 0) {
    return (
      <EmptyState
        icon={<BarChart3 size={32} />}
        title="暂无真题"
        desc="真题数据正在准备中"
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* 科目分类 Tab */}
      <div className="flex items-center gap-2 p-1 bg-gray-100 dark:bg-gray-800 rounded-xl w-fit">
        {categoryCounts.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setActiveCategory(cat.id)}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200',
              activeCategory === cat.id
                ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
            )}
          >
            <span>{cat.icon}</span>
            <span>{cat.label}</span>
            <span className={cn(
              'px-1.5 py-0.5 rounded-md text-xs font-semibold',
              activeCategory === cat.id
                ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
                : 'bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
            )}>
              {cat.count}
            </span>
          </button>
        ))}
      </div>

      {/* 年份列表 */}
      {filteredExams.length === 0 ? (
        <EmptyState
          icon={<BarChart3 size={32} />}
          title="暂无试卷"
          desc="该分类下暂无真题数据"
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredExams.map((exam) => (
            <ExamPaperCard
              key={exam.id}
              id={exam.id}
              year={exam.year}
              name={exam.name}
              questionCount={examCounts[exam.id] ?? 0}
              onStart={() => onStartExam(exam.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** 专项突破 Tab */
function BreakthroughTab({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="text-center py-12">
      <div className="w-16 h-16 mx-auto rounded-2xl bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center mb-4">
        <Zap size={28} className="text-orange-500" />
      </div>
      <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 mb-1">
        专项突破
      </h3>
      <p className="text-sm text-gray-500 mb-4">
        基于错题分析，AI 定制补弱方案
      </p>
      <button
        onClick={onNavigate}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-500 hover:bg-primary-600 transition-colors"
      >
        进入突破模式 <ChevronRight size={14} />
      </button>
    </div>
  );
}

// ──────────────────── 通用组件 ────────────────────

function EmptyState({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-gray-400">
      <div className="mb-3 opacity-40">{icon}</div>
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs mt-0.5">{desc}</p>
    </div>
  );
}


