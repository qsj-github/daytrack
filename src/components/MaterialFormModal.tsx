import { useState, useEffect, useRef } from 'react';
import { X, Link as LinkIcon, Upload, Tag as TagIcon } from 'lucide-react';
import { useMaterialStore } from '../store/useMaterialStore';
import { useTaskStore } from '../store/useTaskStore';
import { type StudyMaterial, type MaterialType, type MaterialDifficulty } from '../types';

interface MaterialFormModalProps {
  material: StudyMaterial | null;
  learningPathId: string | null;
  onClose: () => void;
}

const TAG_COLORS = [
  { key: 'blue',   label: '蓝色',   class: 'bg-blue-100 text-blue-700 border-blue-200' },
  { key: 'green',  label: '绿色',   class: 'bg-green-100 text-green-700 border-green-200' },
  { key: 'red',    label: '红色',   class: 'bg-red-100 text-red-700 border-red-200' },
  { key: 'yellow', label: '黄色',   class: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  { key: 'purple', label: '紫色',   class: 'bg-purple-100 text-purple-700 border-purple-200' },
  { key: 'pink',   label: '粉色',   class: 'bg-pink-100 text-pink-700 border-pink-200' },
  { key: 'gray',   label: '灰色',   class: 'bg-gray-100 text-gray-700 border-gray-200' },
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
    };

    if (material) {
      await updateMaterial(material.id, base);
    } else {
      let pdfData: Uint8Array | undefined;
      if (type === 'pdf' && pdfFile) {
        pdfData = new Uint8Array(await pdfFile.arrayBuffer());
      }
      await addMaterial({ ...base, pdfData });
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
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-3xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
            {material ? '编辑资料' : '添加资料'}
          </h2>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors text-gray-500">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 资料类型 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5">类型</label>
            <div className="flex gap-2">
              {([
                { value: 'article' as const, icon: LinkIcon, label: '文章链接' },
                { value: 'pdf' as const, icon: Upload, label: 'PDF 文件' },
              ]).map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setType(opt.value)}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-sm font-bold transition-all ${
                    type === opt.value
                      ? 'bg-primary-600 text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
                  }`}
                >
                  <opt.icon size={16} />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* URL 或 PDF */}
          {type === 'article' ? (
            <div>
              <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5">
                文章 URL <span className="text-red-500">*</span>
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/article"
                required={type === 'article'}
                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-gray-900 dark:text-gray-100"
              />
            </div>
          ) : (
            <div
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
              className="border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-2xl p-6 text-center cursor-pointer hover:border-primary-400 transition-colors"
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
              <Upload size={32} className="mx-auto text-gray-400 mb-2" />
              <p className="text-sm text-gray-500">
                {pdfFile ? pdfFile.name : '拖拽 PDF 到此处或点击选择'}
              </p>
            </div>
          )}

          {/* 标题 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5">
              标题 <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="资料标题"
              required
              className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500 text-gray-900 dark:text-gray-100"
            />
          </div>

          {/* 难度 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5">难度</label>
            <div className="flex gap-2">
              {([
                { value: 'beginner' as const, label: '入门', emoji: '🌱' },
                { value: 'intermediate' as const, label: '进阶', emoji: '🌿' },
                { value: 'advanced' as const, label: '高级', emoji: '🌳' },
              ]).map(d => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDifficulty(d.value)}
                  className={`flex-1 py-2 px-3 rounded-xl text-sm font-bold transition-all ${
                    difficulty === d.value
                      ? 'bg-primary-600 text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                  }`}
                >
                  {d.emoji} {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* 标签 */}
          <div>
            <label className="block text-sm font-bold text-gray-400 dark:text-gray-500 mb-1.5 flex items-center gap-2">
              <TagIcon size={14} /> 标签
            </label>
            <div className="flex flex-wrap gap-2 mb-2">
              {tags.map(tag => {
                const colorOption = TAG_COLORS.find(c => c.key === tag.color) || TAG_COLORS[6];
                const isSelected = selectedTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => handleToggleTag(tag.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${
                      isSelected
                        ? 'ring-2 ring-offset-1 ring-blue-400 ' + colorOption.class
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                    }`}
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
                className="flex-1 px-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
              <select
                value={newTagColor}
                onChange={(e) => setNewTagColor(e.target.value)}
                className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white dark:bg-gray-800"
              >
                {TAG_COLORS.map(c => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCreateTag}
                className="px-3 py-1.5 text-xs bg-blue-500 text-white rounded-lg hover:bg-blue-600"
              >
                创建
              </button>
            </div>
          </div>

          {/* 操作按钮 */}
          <div className="flex items-center justify-between pt-4">
            {material && (
              <button
                type="button"
                onClick={handleDelete}
                className="flex items-center gap-2 px-4 py-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-colors"
              >
                {deleteConfirm ? '确认删除?' : '删除'}
              </button>
            )}
            <div className={`flex gap-3 ${material ? 'ml-auto' : 'w-full'}`}>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 bg-gray-100 dark:bg-gray-800 text-gray-500 font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-6 py-2 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-xl transition-all hover:scale-105"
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
