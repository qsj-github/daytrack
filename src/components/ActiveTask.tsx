import { useState, useEffect } from 'react';
import { Square } from 'lucide-react';
import { useActivityStore } from '../store/useActivityStore';
import { CATEGORIES } from '../types';

export function ActiveTask() {
  const { currentActivity, stopActivity } = useActivityStore();
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!currentActivity) return;

    // 每秒更新一次已过时间
    const interval = setInterval(() => {
      const startTime = new Date(currentActivity.startTime).getTime();
      const now = new Date().getTime();
      setElapsed(Math.floor((now - startTime) / 1000));
    }, 1000);

    return () => clearInterval(interval);
  }, [currentActivity]);

  if (!currentActivity) return null;

  const category = CATEGORIES[currentActivity.category];
  const Icon = category.icon;

  const formatTime = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return [hrs, mins, secs]
      .map(v => v < 10 ? "0" + v : v)
      .filter((v, i) => v !== "00" || i > 0)
      .join(":");
  };

  return (
    <div className="bg-primary-600 p-6 rounded-2xl text-white shadow-xl shadow-primary-200 animate-pulse-subtle">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-white/20 rounded-lg backdrop-blur-md">
            <Icon size={20} className="text-white" />
          </div>
          <span className="text-sm font-medium opacity-80 uppercase tracking-widest">正在进行</span>
        </div>
        <button 
          onClick={stopActivity}
          className="p-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors group"
        >
          <Square size={18} fill="currentColor" />
        </button>
      </div>

      <div className="flex flex-col items-center py-2">
        <h3 className="text-xl font-bold mb-1">
          {currentActivity.description || category.label}
        </h3>
        <p className="text-4xl font-mono font-bold tracking-tighter">
          {formatTime(elapsed)}
        </p>
      </div>
    </div>
  );
}
