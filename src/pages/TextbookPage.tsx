import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { TextbookReader } from '@/components/textbook/TextbookReader';
import { ChapterQADrawer } from '@/components/textbook/ChapterQADrawer';
import { useTextbookStore } from '@/store/useTextbookStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { getChapters } from '@/data/textbook/chapterTree';

export function TextbookPage() {
  const { subjectId, nodeId: urlNodeId } = useParams();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.currentUser);
  const { activeNodeId, setActiveNodeId, loadProgress } = useTextbookStore();
  const startKnowledgePointPractice = usePracticeStore((s) => s.startKnowledgePointPractice);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const subject = subjectId || 'wangdao-structures';
  const chapters = getChapters(subject);

  // URL 是唯一真相源：直接使用 URL 中的 nodeId（如果属于当前科目），否则回退到首节点
  const nodeId = (() => {
    if (urlNodeId && chapters.some(c => c.id === urlNodeId)) return urlNodeId;
    return chapters[0]?.id ?? null;
  })();

  // URL 修正 + Store 同步：当 subject/urlNodeId 变化时执行
  useEffect(() => {
    const currentChapters = getChapters(subject);
    const isValidUrlNode = urlNodeId && currentChapters.some(c => c.id === urlNodeId);

    if (isValidUrlNode) {
      // URL nodeId 有效：同步到 store（如果不同）
      if (urlNodeId !== activeNodeId) {
        setActiveNodeId(urlNodeId);
      }
    } else {
      // URL nodeId 无效：重定向到首节点
      if (currentChapters.length > 0) {
        const firstId = currentChapters[0].id;
        setActiveNodeId(firstId);
        navigate(`/textbook/${subject}/${firstId}`, { replace: true });
      }
    }
  }, [subject, urlNodeId]);

  // 加载阅读进度
  useEffect(() => {
    if (!currentUser) return;
    loadProgress(currentUser.id, subject);
  }, [currentUser, subject, loadProgress]);

  const handlePractice = (targetNodeId: string, questionIds: string[]) => {
    if (questionIds.length === 0 || !currentUser) return;
    startKnowledgePointPractice(subject, questionIds);
    navigate('/practice');
  };

  // 切换科目：导航到新科目首节点
  const handleSubjectChange = (newSubject: string) => {
    if (newSubject === subject) return;
    const newChapters = getChapters(newSubject);
    const firstNodeId = newChapters.length > 0 ? newChapters[0].id : null;
    if (firstNodeId) {
      navigate(`/textbook/${newSubject}/${firstNodeId}`, { replace: true });
    } else {
      navigate(`/textbook/${newSubject}`, { replace: true });
    }
  };

  // 内部节点切换（点击目录/上下节）：直接导航
  const handleNodeChange = (newNodeId: string) => {
    if (newNodeId === nodeId) return;
    if (chapters.some(c => c.id === newNodeId)) {
      navigate(`/textbook/${subject}/${newNodeId}`, { replace: true });
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col relative">
      <TextbookReader
        subject={subject}
        nodeId={nodeId}
        onPractice={handlePractice}
        onQA={() => setDrawerOpen(true)}
        onSubjectChange={handleSubjectChange}
        onNodeChange={handleNodeChange}
      />
      {drawerOpen && nodeId && (
        <ChapterQADrawer
          subject={subject}
          nodeId={nodeId}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </div>
  );
}
