import { useState, useEffect } from 'react';
import { BookOpen, FileText, Save, Trash2, X } from 'lucide-react';
import { useQuestionNoteStore } from '../store/useQuestionNoteStore';

interface Props {
  questionId: string;
  onClose: () => void;
}

export function QuestionNoteEditor({ questionId, onClose }: Props) {
  const { notes, loadNote, saveNote, deleteNote } = useQuestionNoteStore();
  const [content, setContent] = useState('');
  const [knowledgePoint, setKnowledgePoint] = useState('');
  const [pdfMaterialId, setPdfMaterialId] = useState('');
  const [pdfPage, setPdfPage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setContent('');
    setKnowledgePoint('');
    setPdfMaterialId('');
    setPdfPage('');

    loadNote(questionId).then(note => {
      if (active && note) {
        setContent(note.content);
        setKnowledgePoint(note.knowledgePoint || '');
        setPdfMaterialId(note.pdfMaterialId || '');
        setPdfPage(note.pdfPage?.toString() || '');
      }
    });

    return () => {
      active = false;
    };
  }, [questionId, loadNote]);

  const existing = notes.get(questionId);

  const handleSave = async () => {
    if (!content.trim()) return;
    setSaving(true);
    await saveNote(questionId, content.trim(), {
      knowledgePoint: knowledgePoint.trim() || undefined,
      pdfMaterialId: pdfMaterialId.trim() || undefined,
      pdfPage: pdfPage ? parseInt(pdfPage, 10) : undefined,
    });
    setSaving(false);
    onClose();
  };

  const handleDelete = async () => {
    await deleteNote(questionId);
    onClose();
  };

  return (
    <div className="card-base !p-4 mt-3" style={{ borderLeft: '3px solid var(--color-primary)' }}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <BookOpen size={14} style={{ color: 'var(--color-primary)' }} />
          <span className="text-caption-bold" style={{ color: 'var(--color-ink)' }}>题目笔记</span>
        </div>
        <button onClick={onClose} className="p-1 rounded hover:bg-gray-100">
          <X size={14} style={{ color: 'var(--color-steel)' }} />
        </button>
      </div>

      <textarea
        value={content}
        onChange={e => setContent(e.target.value)}
        placeholder="记录这道题的要点、易错点、解题思路..."
        className="w-full p-3 rounded-md text-body-sm resize-none focus:outline-none focus:ring-1"
        rows={4}
        style={{
          backgroundColor: 'var(--color-canvas)',
          border: '1px solid var(--color-hairline)',
          color: 'var(--color-ink)',
        }}
      />

      <div className="grid grid-cols-3 gap-2 mt-2">
        <div>
          <label className="text-micro block mb-1" style={{ color: 'var(--color-steel)' }}>知识点</label>
          <input
            value={knowledgePoint}
            onChange={e => setKnowledgePoint(e.target.value)}
            placeholder="关联知识点"
            className="w-full px-2 py-1.5 rounded text-caption"
            style={{
              backgroundColor: 'var(--color-canvas)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-ink)',
            }}
          />
        </div>
        <div>
          <label className="text-micro block mb-1" style={{ color: 'var(--color-steel)' }}>PDF 资料 ID</label>
          <input
            value={pdfMaterialId}
            onChange={e => setPdfMaterialId(e.target.value)}
            placeholder="材料 ID"
            className="w-full px-2 py-1.5 rounded text-caption"
            style={{
              backgroundColor: 'var(--color-canvas)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-ink)',
            }}
          />
        </div>
        <div>
          <label className="text-micro block mb-1" style={{ color: 'var(--color-steel)' }}>页码</label>
          <input
            value={pdfPage}
            onChange={e => setPdfPage(e.target.value)}
            placeholder="页码"
            type="number"
            min="1"
            className="w-full px-2 py-1.5 rounded text-caption"
            style={{
              backgroundColor: 'var(--color-canvas)',
              border: '1px solid var(--color-hairline)',
              color: 'var(--color-ink)',
            }}
          />
        </div>
      </div>

      <div className="flex items-center gap-2 mt-3">
        <button
          onClick={handleSave}
          disabled={!content.trim() || saving}
          className="btn-primary flex items-center gap-1.5 !text-caption"
        >
          <Save size={12} />
          {saving ? '保存中...' : existing ? '更新笔记' : '保存笔记'}
        </button>
        {existing && (
          <button
            onClick={handleDelete}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-caption transition-all"
            style={{ color: 'var(--color-error)', backgroundColor: 'var(--card-tint-rose)' }}
          >
            <Trash2 size={12} />
            删除
          </button>
        )}
        {pdfMaterialId && pdfPage && (
          <a
            href={`/materials/${pdfMaterialId}?page=${pdfPage}`}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-caption transition-all ml-auto"
            style={{ color: 'var(--color-link-blue)', backgroundColor: 'var(--card-tint-sky)' }}
          >
            <FileText size={12} />
            跳转 PDF 第 {pdfPage} 页
          </a>
        )}
      </div>
    </div>
  );
}
