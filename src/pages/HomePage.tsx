import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, BarChart3, Zap, Brain, ChevronRight,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useStudyProgressStore } from '@/store/useStudyProgressStore';
import { getAvailableChapters, getTextbookQuestions, getExamQuestionsById, initQuestionBank } from '@/data/questions';
import { TEXTBOOK_SUBJECTS, EXAM_SUBJECTS } from '@/data/questions/subjectsConfig';
import { SubjectCard } from '@/components/SubjectCard';
import { ChapterList } from '@/components/ChapterList';
import { ExamPaperCard } from '@/components/ExamPaperCard';

// ──────────────────── Tab 定义 ────────────────────

type TabKey = 'subjects' | 'exams' | 'breakthrough';

interface TabDef {
  key: TabKey;
  label: string;
  icon: React.ReactNode;
}

const TABS: TabDef[] = [
  { key: 'subjects', label: '科目练习', icon: <BookOpen size={15} /> },
  { key: 'exams', label: '历年真题', icon: <BarChart3 size={15} /> },
  { key: 'breakthrough', label: '专项突破', icon: <Zap size={15} /> },
];

// ──────────────────── 主页 ────────────────────

export function HomePage() {
  const navigate = useNavigate();
  const store = usePracticeStore();
  const progressStore = useStudyProgressStore();

  const [activeTab, setActiveTab] = useState<TabKey>('subjects');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [examCounts, setExamCounts] = useState<Record<string, number>>({});

  // 初始化
  useEffect(() => {
    progressStore.fetchAll();
    const all = TEXTBOOK_SUBJECTS.map((s) => ({ id: s.id, name: s.name }));
    if (all.length > 0 && !selectedSubject) {
      setSelectedSubject(all[0].id);
    }
  }, []);

  // 加载真题题数
  useEffect(() => {
    initQuestionBank().then(() => {
      const counts: Record<string, number> = {};
      EXAM_SUBJECTS.forEach((exam) => {
        counts[exam.id] = getExamQuestionsById(exam.id).length;
      });
      setExamCounts(counts);
    });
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

  // 真题按年份倒序
  const sortedExams = [...EXAM_SUBJECTS].sort((a, b) => b.year - a.year);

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

        {/* Tab 导航 */}
        <div className="border-b border-gray-200 dark:border-gray-800">
          <nav className="flex gap-1 overflow-x-auto scrollbar-none -mb-px">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-all duration-200',
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 dark:text-primary-400'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-300'
                )}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Tab 内容区 — 淡入淡出 */}
        <div className="relative min-h-[200px]">
          <div
            key={activeTab}
            className="animate-tab-fade-in"
          >
            {activeTab === 'subjects' && (
              <SubjectsTab
                subjects={subjects}
                selectedSubject={selectedSubject}
                onSelectSubject={setSelectedSubject}
                progressStore={progressStore}
              />
            )}
            {activeTab === 'exams' && (
              <ExamsTab
                exams={sortedExams}
                examCounts={examCounts}
                onStartExam={(examId) => store.startExamPaperPractice(examId)}
              />
            )}
            {activeTab === 'breakthrough' && (
              <BreakthroughTab onNavigate={() => navigate('/breakthrough')} />
            )}
          </div>
        </div>

        {/* 底部章节目录 — 仅科目练习 Tab 显示 */}
        {activeTab === 'subjects' && selectedSubject && (
          <ChapterList
            chapters={chapters}
            completedChapters={completedChapters}
            completedCount={completedCount}
            totalChapters={chapters.length}
            currentRound={currentRound}
            getQuestionCount={chapterQuestionsCount}
            onStartRound2={() => progressStore.startRound2(selectedSubject)}
            onStartChapter={(ch) =>
              store.startChapterPractice(selectedSubject, ch)
            }
          />
        )}
      </div>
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
  progressStore: ReturnType<typeof useStudyProgressStore>;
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
  exams: { id: string; name: string; year: number }[];
  examCounts: Record<string, number>;
  onStartExam: (examId: string) => void;
}) {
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
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {exams.map((exam) => (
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


