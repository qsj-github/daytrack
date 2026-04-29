import { BarChart3, ArrowLeft, RotateCcw } from 'lucide-react';

interface PracticeResultPanelProps {
  total: number;
  correct: number;
  results: Record<string, { isCorrect: boolean }>;
  onRetry: () => void;
  onBack: () => void;
}

export function PracticeResultPanel({ total, correct, onRetry, onBack }: PracticeResultPanelProps) {
  const rate = total > 0 ? Math.round((correct / total) * 100) : 0;

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-8 text-center">
      <div className="w-20 h-20 mx-auto bg-gradient-to-br from-primary-500 to-indigo-600 rounded-full flex items-center justify-center mb-4">
        <BarChart3 size={36} className="text-white" />
      </div>

      <h2 className="text-xl font-black text-gray-900 dark:text-gray-100 mb-2">练习完成！</h2>
      <p className="text-sm text-gray-400 mb-6">以下是你的答题统计</p>

      <div className="flex items-center justify-center gap-8 mb-6">
        <div className="text-center">
          <p className="text-3xl font-black text-gray-900 dark:text-gray-100">{total}</p>
          <p className="text-xs text-gray-400 mt-1">总题数</p>
        </div>
        <div className="w-px h-12 bg-gray-200 dark:bg-gray-700" />
        <div className="text-center">
          <p className="text-3xl font-black text-green-500">{correct}</p>
          <p className="text-xs text-gray-400 mt-1">正确</p>
        </div>
        <div className="w-px h-12 bg-gray-200 dark:bg-gray-700" />
        <div className="text-center">
          <p className="text-3xl font-black text-red-500">{total - correct}</p>
          <p className="text-xs text-gray-400 mt-1">错误</p>
        </div>
        <div className="w-px h-12 bg-gray-200 dark:bg-gray-700" />
        <div className="text-center">
          <p className={`text-3xl font-black ${rate >= 60 ? 'text-green-500' : rate >= 40 ? 'text-yellow-500' : 'text-red-500'}`}>{rate}%</p>
          <p className="text-xs text-gray-400 mt-1">正确率</p>
        </div>
      </div>

      <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2 mb-6">
        <div
          className={`h-2 rounded-full transition-all ${rate >= 60 ? 'bg-green-500' : rate >= 40 ? 'bg-yellow-500' : 'bg-red-500'}`}
          style={{ width: `${rate}%` }}
        />
      </div>

      <div className="flex items-center justify-center gap-3">
        <button onClick={onBack} className="flex items-center gap-1.5 px-4 py-2.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-sm font-bold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 transition-all">
          <ArrowLeft size={14} />
          返回
        </button>
        <button onClick={onRetry} className="flex items-center gap-1.5 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white text-sm font-bold rounded-xl transition-all">
          <RotateCcw size={14} />
          重新练习
        </button>
      </div>
    </div>
  );
}
