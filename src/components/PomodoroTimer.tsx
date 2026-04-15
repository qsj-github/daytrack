import { useState, useEffect, useCallback } from 'react';
import { Play, Pause, RotateCcw, Coffee, Zap, Settings as SettingsIcon } from 'lucide-react';
import { usePomodoroStore } from '../store/usePomodoroStore';
import { useActivityStore } from '../store/useActivityStore';
import { useTaskStore } from '../store/useTaskStore';
import { formatClockTime } from '../utils/timeUtils';

export function PomodoroTimer() {
  const { status, timeLeft, tick, startFocus, startShortBreak, startLongBreak, resetTimer, currentTaskId, setCurrentTask } = usePomodoroStore();
  const { startActivity, stopActivity, currentActivity } = useActivityStore();
  const { tasks } = useTaskStore();
  const [isActive, setIsActive] = useState(false);

  // 计时逻辑
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isActive && timeLeft > 0) {
      interval = setInterval(() => {
        tick();
      }, 1000);
    } else if (timeLeft === 0) {
      setIsActive(false);
      // 番茄结束提醒
      if (typeof Notification !== 'undefined' && status === 'focus') {
        new Notification("番茄完成！", { body: "辛苦了，休息一下吧！" });
        stopActivity(); // 完成番茄时自动停止当前活动记录
      } else if (typeof Notification !== 'undefined') {
        new Notification("休息结束！", { body: "准备好开始下一段专注了吗？" });
      }
    }
    return () => clearInterval(interval);
  }, [isActive, timeLeft, tick, status, stopActivity]);

  // 请求通知权限
  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  const handleToggle = useCallback(() => {
    if (!isActive && status === 'idle') {
      startFocus();
      // 如果没有正在进行的活动，自动开启一个“学习/工作”活动
      if (!currentActivity) {
        startActivity('study', '番茄专注中');
      }
    }
    setIsActive(!isActive);
  }, [isActive, status, startFocus, startActivity, currentActivity]);

  const handleReset = useCallback(() => {
    setIsActive(false);
    resetTimer();
    if (status === 'focus') {
      stopActivity();
    }
  }, [resetTimer, status, stopActivity]);

  const getStatusColor = () => {
    switch (status) {
      case 'focus': return 'from-orange-500 to-red-500';
      case 'shortBreak': return 'from-emerald-400 to-teal-500';
      case 'longBreak': return 'from-blue-400 to-indigo-500';
      default: return 'from-gray-100 to-gray-200';
    }
  };

  const getStatusLabel = () => {
    switch (status) {
      case 'focus': return '专注中';
      case 'shortBreak': return '短休息';
      case 'longBreak': return '长休息';
      default: return '准备开始';
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 p-8 rounded-[2.5rem] border border-gray-100 dark:border-gray-800 shadow-sm space-y-8 relative overflow-hidden group">
      {/* 装饰背景环 */}
      <div className={`absolute -top-20 -right-20 w-48 h-48 bg-gradient-to-br ${getStatusColor()} opacity-[0.03] rounded-full blur-3xl transition-colors duration-500`} />
      
      <div className="flex items-center justify-between relative">
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full animate-pulse ${status === 'focus' ? 'bg-red-500' : status === 'idle' ? 'bg-gray-300' : 'bg-emerald-500'}`} />
          <span className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">{getStatusLabel()}</span>
        </div>
        <button className="p-2 text-gray-300 hover:text-gray-600 hover:bg-gray-50 rounded-xl transition-all">
          <SettingsIcon size={18} />
        </button>
      </div>

      <div className="flex flex-col items-center justify-center space-y-4 relative">
        <div className="w-full mb-2">
          <select
            value={currentTaskId || ''}
            onChange={(e) => setCurrentTask(e.target.value || null)}
            className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 text-gray-600 dark:text-gray-300"
          >
            <option value="">无关联任务</option>
            {tasks
              .filter(t => t.status !== 'done')
              .map(task => (
                <option key={task.id} value={task.id}>
                  {task.title} ({Math.floor(task.totalFocusTime / 60)}h)
                </option>
              ))}
          </select>
        </div>
        <div className="text-7xl font-mono font-black text-gray-900 dark:text-gray-100 tracking-tighter tabular-nums drop-shadow-sm">
          {formatClockTime(timeLeft)}
        </div>
        
        <div className="flex items-center gap-3">
          <button 
            onClick={handleToggle}
            className={`
              w-16 h-16 rounded-2xl flex items-center justify-center shadow-lg transition-all active:scale-90
              ${isActive 
                ? 'bg-white border-2 border-gray-100 text-gray-600 hover:border-gray-200' 
                : `bg-gradient-to-br ${getStatusColor()} text-white shadow-orange-200 hover:shadow-xl`}
            `}
          >
            {isActive ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" className="ml-1" />}
          </button>
          
          <button 
            onClick={handleReset}
            className="w-12 h-12 bg-gray-50 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-2xl flex items-center justify-center transition-all active:rotate-180"
          >
            <RotateCcw size={20} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 pt-2 relative">
        <button 
          onClick={() => { setIsActive(false); startFocus(); }}
          className={`py-3 px-2 rounded-2xl flex flex-col items-center gap-1.5 transition-all ${status === 'focus' ? 'bg-red-50 text-red-600 ring-1 ring-red-100' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'}`}
        >
          <Zap size={16} fill={status === 'focus' ? "currentColor" : "none"} />
          <span className="text-[10px] font-bold uppercase tracking-wider">专注</span>
        </button>
        <button 
          onClick={() => { setIsActive(false); startShortBreak(); }}
          className={`py-3 px-2 rounded-2xl flex flex-col items-center gap-1.5 transition-all ${status === 'shortBreak' ? 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'}`}
        >
          <Coffee size={16} fill={status === 'shortBreak' ? "currentColor" : "none"} />
          <span className="text-[10px] font-bold uppercase tracking-wider">短休</span>
        </button>
        <button 
          onClick={() => { setIsActive(false); startLongBreak(); }}
          className={`py-3 px-2 rounded-2xl flex flex-col items-center gap-1.5 transition-all ${status === 'longBreak' ? 'bg-blue-50 text-blue-600 ring-1 ring-blue-100' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'}`}
        >
          <Coffee size={16} fill={status === 'longBreak' ? "currentColor" : "none"} />
          <span className="text-[10px] font-bold uppercase tracking-wider">长休</span>
        </button>
      </div>
    </div>
  );
}
