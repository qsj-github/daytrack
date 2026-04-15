import { useState } from 'react';
import { BrowserRouter, Routes, Route, Outlet, Navigate } from 'react-router-dom';
import { Calendar } from 'lucide-react';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Toaster } from 'react-hot-toast';

import { Sidebar } from './components/Sidebar';
import { RecordPanel } from './components/RecordPanel';
import { TodayPage } from './pages/TodayPage';
import { StatsPage } from './pages/StatsPage';
import { TasksPage } from './pages/TasksPage';
import { JournalPage } from './pages/JournalPage';
import { DocPage } from './pages/DocPage';

function MainLayout() {
  const [showRecordPanel, setShowRecordPanel] = useState(false);

  return (
    <div className="flex h-screen w-screen bg-gray-50 dark:bg-gray-950 overflow-hidden font-sans transition-colors duration-300">
      <Sidebar onShowRecordPanel={() => setShowRecordPanel(true)} />

      <main className="flex-1 flex flex-col overflow-hidden bg-gray-50/50 dark:bg-gray-950/50">
        <header className="h-20 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-b border-gray-100 dark:border-gray-800 flex items-center justify-between px-10 z-10">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">今天 · 行迹</h1>
            <p className="text-xs font-medium text-gray-400 dark:text-gray-500 uppercase tracking-widest mt-0.5 flex items-center gap-1.5">
              <Calendar size={12} />
              {format(new Date(), 'yyyy年MM月dd日 EEEE', { locale: zhCN })}
            </p>
          </div>
          
          <div className="flex items-center gap-3">
             <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-primary-500 to-indigo-500 border-2 border-white dark:border-gray-800 shadow-sm" />
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </main>

      {showRecordPanel && (
        <RecordPanel onClose={() => setShowRecordPanel(false)} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" />
      <Routes>
        <Route path="/" element={<MainLayout />}>
          <Route index element={<TodayPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="journal/:date" element={<JournalPage />} />
          <Route path="doc/:id" element={<DocPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}