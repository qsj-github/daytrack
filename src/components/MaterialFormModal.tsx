import { useState, useEffect, useRef } from 'react';
import { X, Link as LinkIcon, Upload, Tag as TagIcon, BookOpen } from 'lucide-react';
import { useMaterialStore } from '../store/useMaterialStore';
import { useTaskStore } from '../store/useTaskStore';
import { type StudyMaterial, type MaterialType, type MaterialDifficulty } from '../types';
import { QuestionLinker } from './QuestionLinker';
import { getChapters } from '@/data/textbook/chapterTree';

const DATA_STRUCTURES_CHAPTERS = getChapters('wangdao-structures');

interface MaterialFormModalProps {
  material: StudyMaterial | null;
  learningPathId: string | null;
  onClose: () => void;
}

const TAG_COLORS = [
  { key: 'blue',   label: '蓝色',   bg: 'var(--card-tint-sky)', color: 'var(--color-link-blue)' },
  { key: 'green',  label: '绿色',   bg: 'var(--card-tint-mint)', color: 'var(--color-success)' },
  { key: 'red',    label: '红色',   bg: 'var(--card-tint-rose)', color: 'var(--color-error)' },
  { key: 'yellow', label: '黄色',   bg: 'var(--card-tint-yellow)', color: 'var(--color-charcoal)' },
  { key: 'purple', label: '紫色',   bg: 'var(--card-tint-lavender)', color: 'var(--color-brand-purple-800)' },
  { key: 'pink',   label: '粉色',   bg: 'var(--card-tint-rose)', color: 'var(--color-brand-pink-deep)' },
  { key: 'gray',   label: '灰色',   bg: 'var(--card-tint-gray)', color: 'var(--color-slate)' },
] as const;

export function MaterialFormModal({ material, learningPathId, onClose }: MaterialFormModalProps) {
  const { addMaterial, updateMaterial, deleteMaterial } = useMaterialStore();
  const { tags, fetchTags, createTag } = useTaskStore();

  const [title, setTitle] = useState(material?.title || '');
  const [type, setType] = useState<MaterialType>(material?.type || 'article');
  const [url, setUrl] = useState(material?.url || '');
  const [difficulty, setDifficulty] = useState<MaterialDifficulty>(material?.difficulty || 'beginner');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(material?.tags || []);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('blue');
  const [linkedQuestionIds, setLinkedQuestionIds] = useState<string[]>(material?.linkedQuestionIds || []);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>(material?.nodeIds || []);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchTags();
  }, [fetchTags]);

  useEffect(() => {
    if (deleteConfirm) {
      const timer = setTimeout(() => setDeleteConfirm(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [deleteConfirm]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const base = {
      title: title.trim(),
      type,
      url: type === 'article' ? url.trim() : null,
      tags: selectedTagIds,
      difficulty,
      learningPathId: learningPathId,
      order: material?.order ?? 0,
      nodeIds: selectedNodeIds,
    };

    if (material) {
      await updateMaterial(material.id, base);

      // 同步关联题目
      for (const qId of linkedQuestionIds) {
        if (!material.linkedQuestionIds?.includes(qId)) {
          await useMaterialStore.getState().linkToQuestion(material.id, qId);
        }
      }
      for (const qId of material.linkedQuestionIds || []) {
        if (!linkedQuestionIds.includes(qId)) {
          await useMaterialStore.getState().unlinkQuestion(material.id, qId);
        }
      }
    } else {
      let pdfData: Uint8Array | undefined;
      if (type === 'pdf' && pdfFile) {
        pdfData = new Uint8Array(await pdfFile.arrayBuffer());
      }
      const newId = await addMaterial({ ...base, pdfData });
      // 同步关联题目（仅新增路径，编辑路径已在上面处理）
      for (const qId of linkedQuestionIds) {
        await useMaterialStore.getState().linkToQuestion(newId, qId);
      }
    }
    onClose();
  };

  const handleDelete = async () => {
    if (material && deleteConfirm) {
      await deleteMaterial(material.id);
      onClose();
    } else {
      setDeleteConfirm(true);
    }
  };

  const handleCreateTag = async () => {
    if (!newTagName.trim()) return;
    await createTag(newTagName.trim(), newTagColor);
    setNewTagName('');
  };

  const handleToggleTag = (tagId: string) => {
    setSelectedTagIds(prev =>
      prev.includes(tagId) ? prev.filter(id => id !== tagId) : [...prev, tagId]
    );
  };

  const handleToggleNode = (nodeId: string) => {
    setSelectedNodeIds(prev =>
      prev.includes(nodeId) ? prev.filter(id => id !== nodeId) : [...prev, nodeId]
    );
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.type === 'application/pdf') {
      setPdfFile(file);
      setTitle(file.name.replace(/\.pdf$/i, ''));
      setType('pdf');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}>
      <div className="card-base w-full max-w-md !p-6 space-y-4 shadow-modal max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-h5" style={{ color: 'var(--color-ink)' }}>
            {material ? '编辑资料' : '添加资料'}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-md transition-colors" style={{ color: 'var(--color-steel)' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>类型</label>
            <div className="flex gap-2">
              {([
                { value: 'article' as const, icon: LinkIcon, label: '文章链接' },
                { value: 'pdf' as const, icon: Upload, label: 'PDF 文件' },
              ]).map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setType(opt.value)}
                  className="flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-caption-bold transition-all"
                  style={{
                    backgroundColor: type === opt.value ? 'var(--color-primary)' : 'var(--color-surface)',
                    color: type === opt.value ? 'var(--color-on-dark)' : 'var(--color-steel)',
                  }}
                >
                  <opt.icon size={14} />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* URL 或 PDF */}
          {type === 'article' ? (
            <div>
              <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>
                文章 URL <span style={{ color: 'var(--color-error)' }}>*</span>
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/article"
                required={type === 'article'}
                className="input-field w-full"
              />
            </div>
          ) : (
            <div
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
              className="border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors"
              style={{ borderColor: 'var(--color-hairline)', color: 'var(--color-steel)' }}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setPdfFile(file);
                    setTitle(file.name.replace(/\.pdf$/i, ''));
                  }
                }}
                className="hidden"
              />
              <Upload size={28} className="mx-auto mb-2" style={{ color: 'var(--color-stone)' }} />
              <p className="text-body-sm">
                {pdfFile ? pdfFile.name : '拖拽 PDF 到此处或点击选择'}
              </p>
            </div>
          )}

          <div>
            <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>
              标题 <span style={{ color: 'var(--color-error)' }}>*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="资料标题"
              required
              className="input-field w-full"
            />
          </div>

          <div>
            <label className="block text-caption-bold mb-1.5" style={{ color: 'var(--color-slate)' }}>难度</label>
            <div className="flex gap-2">
              {([
                { value: 'beginner' as const, label: '入门' },
                { value: 'intermediate' as const, label: '进阶' },
                { value: 'advanced' as const, label: '高级' },
              ]).map(d => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDifficulty(d.value)}
                  className="flex-1 py-2 px-3 rounded-md text-caption-bold transition-all"
                  style={{
                    backgroundColor: difficulty === d.value ? 'var(--color-primary)' : 'var(--color-surface)',
                    color: difficulty === d.value ? 'var(--color-on-dark)' : 'var(--color-steel)',
                  }}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-caption-bold mb-1.5 flex items-center gap-1.5" style={{ color: 'var(--color-slate)' }}>
              <TagIcon size={14} /> 标签
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {tags.map(tag => {
                const colorOption = TAG_COLORS.find(c => c.key === tag.color) || TAG_COLORS[6];
                const isSelected = selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => handleToggleTag(tag.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-caption-bold transition-all"
                    style={{
                      backgroundColor: colorOption.bg,
                      color: colorOption.color,
                      opacity: isSelected ? 1 : 0.6,
                      boxShadow: isSelected ? '0 0 0 2px var(--color-primary)' : 'none',
                    }}
                  >
                    <TagIcon size={10} />
                    {tag.name}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateTag()}
                placeholder="新建标签"
                className="flex-1 px-3 py-1.5 rounded-sm text-caption focus:outline-none"
                style={{ border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)', color: 'var(--color-ink)' }}
              />
              <select
                value={newTagColor}
                onChange={(e) => setNewTagColor(e.target.value)}
                className="px-2 py-1.5 rounded-sm text-caption"
                style={{ border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)', color: 'var(--color-ink)' }}
              >
                {TAG_COLORS.map(c => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCreateTag}
                className="btn-primary !px-3 !py-1.5"
              >
                创建
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
            <QuestionLinker
              linkedIds={linkedQuestionIds}
              onLink={(id) => setLinkedQuestionIds([...linkedQuestionIds, id])}
              onUnlink={(id) => setLinkedQuestionIds(linkedQuestionIds.filter(q => q !== id))}
            />
          </div>

          {/* 关联知识点 */}
          <div className="space-y-2 pt-2" style={{ borderTop: '1px solid var(--color-hairline)' }}>
            <label className="block text-caption-bold mb-1.5 flex items-center gap-1.5" style={{ color: 'var(--color-slate)' }}>
              <BookOpen size={14} /> 关联知识点
            </label>
            <div className="max-h-40 overflow-y-auto rounded-md p-2 space-y-1" style={{ border: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-canvas)' }}>
              {DATA_STRUCTURES_CHAPTERS.map(node => {
                const isSelected = selectedNodeIds.includes(node.id);
                return (
                  <label
                    key={node.id}
                    className="flex items-center gap-2 px-2 py-1 rounded-sm cursor-pointer hover:bg-[var(--color-surface)]"
                    style={{ color: 'var(--color-ink)' }}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleNode(node.id)}
                      className="rounded"
                    />
                    <span className="text-caption">
                      {node.section} {node.label}
                    </span>
                  </label>
                );
              })}
            </div>
            {selectedNodeIds.length > 0 && (
              <p className="text-micro" style={{ color: 'var(--color-steel)' }}>
                已选 {selectedNodeIds.length} 个知识点
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-4">
            {material && (
              <button
                type="button"
                onClick={handleDelete}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors text-caption-bold"
                style={{ color: 'var(--color-error)' }}
              >
                {deleteConfirm ? '确认删除?' : '删除'}
              </button>
            )}
            <div className={`flex gap-3 ${material ? 'ml-auto' : 'w-full'}`}>
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary"
              >
                取消
              </button>
              <button
                type="submit"
                className="btn-primary"
              >
                {material ? '保存' : '添加'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
