import { useState } from 'react';
import { X, Play } from 'lucide-react';
import { useActivityStore } from '../store/useActivityStore';
import { CATEGORIES, CategoryType } from '../types';

interface RecordPanelProps {
  onClose: () => void;
}

export function RecordPanel({ onClose }: RecordPanelProps) {
  const { startActivity } = useActivityStore();
  const [category, setCategory] = useState<CategoryType>('study');
  const [description, setDescription] = useState('');

  const handleStart = async () => {
    await startActivity(category, description);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* 顶部标题栏 */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-gray-100 bg-gray-50/50">
          <h3 className="text-lg font-bold text-gray-800">开启新行迹</h3>
          <button 
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* 描述输入 */}
        <div className="p-6 space-y-6">
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-widest px-1">描述</label>
            <input 
              type="text" 
              placeholder="你正在做什么？（可选）"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all text-gray-800 placeholder:text-gray-400"
            />
          </div>

          {/* 分类选择 */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-widest px-1">分类</label>
            <div className="grid grid-cols-3 gap-3">
              {(Object.values(CATEGORIES)).map((cat) => {
                const Icon = cat.icon;
                const isSelected = category === cat.type;
                return (
                  <button
                    key={cat.type}
                    onClick={() => setCategory(cat.type)}
                    className={`
                      flex flex-col items-center gap-2 p-3 rounded-2xl border-2 transition-all
                      ${isSelected 
                        ? `${cat.color} border-primary-500 ring-2 ring-primary-500/10` 
                        : 'bg-white border-gray-50 text-gray-400 hover:border-gray-200 hover:text-gray-600'}
                    `}
                  >
                    <Icon size={24} />
                    <span className="text-xs font-medium">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 开始按钮 */}
          <button
            onClick={handleStart}
            className="w-full py-4 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-primary-200 transition-all active:scale-95 group"
          >
            <Play size={20} fill="currentColor" />
            <span>开始记录</span>
          </button>
        </div>
      </div>
    </div>
  );
}
