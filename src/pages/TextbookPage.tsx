import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PageCover } from '@/components/PageCover';
import { TextbookChapterTree } from '@/components/textbook/TextbookChapterTree';
import { TextbookReader } from '@/components/textbook/TextbookReader';
import { ChapterQADrawer } from '@/components/textbook/ChapterQADrawer';
import { useTextbookStore } from '@/store/useTextbookStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePracticeStore } from '@/store/usePracticeStore';

export function TextbookPage() {
  const { subjectId, nodeId } = useParams();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.currentUser);
  const { activeNodeId, setActiveNodeId, loadProgress, progress } = useTextbookStore();
  const startKnowledgePointPractice = usePracticeStore((s) => s.startKnowledgePointPractice);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const subject = subjectId || 'wangdao-structures';

  // 首次进入若无 nodeId，自动选中第一章第一节点
  useEffect(() => {
    if (!nodeId && !activeNodeId) {
      import('@/data/textbook/chapterTree').then(({ DATA_STRUCTURES_CHAPTERS }) => {
        if (DATA_STRUCTURES_CHAPTERS.length > 0) {
          setActiveNodeId(DATA_STRUCTURES_CHAPTERS[0].id);
        }
      });
    } else if (nodeId && nodeId !== activeNodeId) {
      setActiveNodeId(nodeId);
    }
  }, [nodeId, activeNodeId, setActiveNodeId]);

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

  return (
    <div className="h-full flex flex-col">
      <PageCover pageKey="textbook" title="教材学习" subtitle="王道数据结构" />
      <div className="flex-1 flex min-h-0">
        <TextbookChapterTree
          activeNodeId={activeNodeId}
          onSelectNode={setActiveNodeId}
          progress={progress}
        />
        <TextbookReader
          subject={subject}
          nodeId={activeNodeId}
          onPractice={handlePractice}
          onQA={() => setDrawerOpen(true)}
        />
      </div>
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
