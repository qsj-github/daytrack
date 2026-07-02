import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { TextbookReader } from '@/components/textbook/TextbookReader';
import { ChapterQADrawer } from '@/components/textbook/ChapterQADrawer';
import { useTextbookStore } from '@/store/useTextbookStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { getChapters } from '@/data/textbook/chapterTree';

/** 408 四科教材列表 */
const TEXTBOOK_SUBJECTS = [
  { id: 'wangdao-structures', name: '数据结构' },
  { id: 'wangdao-organization', name: '组成原理' },
  { id: 'wangdao-os', name: '操作系统' },
  { id: 'wangdao-network', name: '计算机网络' },
];

export function TextbookPage() {
  const { subjectId, nodeId } = useParams();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.currentUser);
  const { activeNodeId, setActiveNodeId, loadProgress } = useTextbookStore();
  const startKnowledgePointPractice = usePracticeStore((s) => s.startKnowledgePointPractice);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const subject = subjectId || 'wangdao-structures';

  // 首次进入或切换科目时，自动选中该科目第一章首节点
  useEffect(() => {
    const chapters = getChapters(subject);
    if (chapters.length === 0) return;

    // 若当前 activeNodeId 不属于此科目，或 URL 指定了 nodeId，则更新
    const belongsToSubject = chapters.some(c => c.id === activeNodeId);
    if (nodeId && nodeId !== activeNodeId) {
      setActiveNodeId(nodeId);
    } else if (!nodeId && !belongsToSubject) {
      setActiveNodeId(chapters[0].id);
    }
  }, [subject, nodeId, activeNodeId, setActiveNodeId]);

  // 加载阅读进度
  useEffect(() => {
    if (!currentUser) return;
    loadProgress(currentUser.id, subject);
  }, [currentUser, subject, loadProgress]);

  // URL 同步
  useEffect(() => {
    if (activeNodeId) {
      navigate(`/textbook/${subject}/${activeNodeId}`, { replace: true });
    }
  }, [activeNodeId, subject, navigate]);

  const handlePractice = (targetNodeId: string, questionIds: string[]) => {
    if (questionIds.length === 0 || !currentUser) return;
    startKnowledgePointPractice(subject, questionIds);
    navigate('/practice');
  };

  // 切换科目：清空当前节点，由上面的 effect 自动选中新科目首节点
  const handleSubjectChange = (newSubject: string) => {
    if (newSubject === subject) return;
    setActiveNodeId(null);
    navigate(`/textbook/${newSubject}`, { replace: true });
  };

  return (
    <div className="h-full flex flex-col relative">
      {/* 科目选择器：固定左上角浮动，不占用 PDF 显示空间 */}
      <div
        className="absolute top-2 left-3 z-30 flex gap-1 px-1.5 py-1 rounded-lg backdrop-blur-md shadow-sm"
        style={{ backgroundColor: 'var(--color-canvas)' }}
      >
        {TEXTBOOK_SUBJECTS.map(s => {
          const active = s.id === subject;
          return (
            <button
              key={s.id}
              onClick={() => handleSubjectChange(s.id)}
              className="px-2.5 py-1 rounded-md text-caption transition-colors"
              style={{
                backgroundColor: active ? 'var(--color-primary)' : 'transparent',
                color: active ? '#fff' : 'var(--color-steel)',
              }}
            >
              {s.name}
            </button>
          );
        })}
      </div>

      <TextbookReader
        subject={subject}
        nodeId={activeNodeId}
        onPractice={handlePractice}
        onQA={() => setDrawerOpen(true)}
      />
      {drawerOpen && activeNodeId && (
        <ChapterQADrawer
          subject={subject}
          nodeId={activeNodeId}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </div>
  );
}
