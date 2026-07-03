import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { BookText, Cpu, Terminal, Network } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { TextbookReader } from '@/components/textbook/TextbookReader';
import { ChapterQADrawer } from '@/components/textbook/ChapterQADrawer';
import { useTextbookStore } from '@/store/useTextbookStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { getChapters } from '@/data/textbook/chapterTree';

/** 408 四科教材列表（含像素复古风格图标） */
interface TextbookSubjectDef {
  id: string;
  name: string;
  icon: LucideIcon;
}
const TEXTBOOK_SUBJECTS: TextbookSubjectDef[] = [
  { id: 'wangdao-structures', name: '数据结构', icon: BookText },
  { id: 'wangdao-organization', name: '组成原理', icon: Cpu },
  { id: 'wangdao-os', name: '操作系统', icon: Terminal },
  { id: 'wangdao-network', name: '计算机网络', icon: Network },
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
      {/* 科目切换器：左上角浮动像素标签栏（2px 硬边 + 像素投影，选中态主色填充）。
          flex-nowrap + flex-shrink-0 防止按钮被压缩折叠；窄屏隐藏文字仅留图标 */}
      <div
        className="absolute top-2 left-3 z-40 flex flex-nowrap gap-0 max-w-[calc(100vw-24px)]"
        style={{
          backgroundColor: 'var(--color-canvas)',
          border: '2px solid var(--color-hairline)',
          boxShadow: '3px 3px 0 0 var(--color-hairline)',
        }}
      >
        {TEXTBOOK_SUBJECTS.map((s, idx) => {
          const active = s.id === subject;
          const Icon = s.icon;
          return (
            <button
              key={s.id}
              onClick={() => handleSubjectChange(s.id)}
              title={s.name}
              className="flex items-center gap-1.5 px-3 py-1.5 transition-colors flex-shrink-0 whitespace-nowrap"
              style={{
                backgroundColor: active ? 'var(--color-primary)' : 'transparent',
                color: active ? '#fff' : 'var(--color-steel)',
                borderRight: idx < TEXTBOOK_SUBJECTS.length - 1 ? '2px solid var(--color-hairline)' : 'none',
              }}
            >
              <Icon size={13} className="flex-shrink-0" />
              <span className="text-caption-bold hidden sm:inline">{s.name}</span>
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
