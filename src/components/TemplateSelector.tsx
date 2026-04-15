import { useState } from 'react';
import { X, FileText } from 'lucide-react';
import { PAGE_TEMPLATES, PageTemplate } from '../types';

interface TemplateSelectorProps {
  onSelect: (template: PageTemplate) => void;
  onClose: () => void;
}

export function TemplateSelector({ onSelect, onClose }: TemplateSelectorProps) {
  const [selectedId, setSelectedId] = useState<string>('blank');

  const selectedTemplate = PAGE_TEMPLATES.find(t => t.id === selectedId) || PAGE_TEMPLATES[0];

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-2xl mx-4 shadow-2xl overflow-hidden">
        {/* 头部 */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
            选择模板
          </h2>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex gap-4 p-6">
          {/* 模板列表 */}
          <div className="w-48 space-y-2">
            {PAGE_TEMPLATES.map(template => (
              <button
                key={template.id}
                onClick={() => setSelectedId(template.id)}
                className={`w-full text-left px-4 py-3 rounded-xl transition-all ${
                  selectedId === template.id
                    ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 ring-1 ring-primary-200 dark:ring-primary-800'
                    : 'hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileText size={16} />
                  <span className="text-sm font-medium">{template.name}</span>
                </div>
              </button>
            ))}
          </div>

          {/* 预览区域 */}
          <div className="flex-1 bg-gray-50 dark:bg-gray-800 rounded-xl p-4">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                {selectedTemplate.name}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {selectedTemplate.description}
              </p>
            </div>

            {/* 模板预览 */}
            <div className="bg-white dark:bg-gray-900 rounded-lg p-4 min-h-[200px] text-sm text-gray-600 dark:text-gray-400">
              {selectedTemplate.blocks.length === 0 ? (
                <p className="text-gray-400 italic">空白文档</p>
              ) : (
                <div className="space-y-1">
                  {selectedTemplate.blocks.map((block: any, idx: number) => (
                    <div key={idx} className="text-gray-500 dark:text-gray-400">
                      {block.type === 'heading' && (
                        <p className={`font-bold ${block.props?.level === 1 ? 'text-base' : 'text-sm'}`}>
                          {block.content?.[0]?.text || '标题'}
                        </p>
                      )}
                      {block.type === 'paragraph' && (
                        <p>{block.content?.[0]?.text || '段落'}</p>
                      )}
                      {block.type === 'bulletListItem' && (
                        <p className="pl-2">• {block.content?.[0]?.text || '列表项'}</p>
                      )}
                      {block.type === 'checkListItem' && (
                        <p className="pl-2">☐ {block.content?.[0]?.text || '待办项'}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 底部按钮 */}
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100 dark:border-gray-800">
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          >
            取消
          </button>
          <button
            onClick={() => onSelect(selectedTemplate)}
            className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
          >
            使用此模板
          </button>
        </div>
      </div>
    </div>
  );
}
