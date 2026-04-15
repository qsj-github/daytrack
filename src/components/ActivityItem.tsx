import { Clock, Tag } from 'lucide-react';
import { format } from 'date-fns';
import { CATEGORIES, ActivityRecord } from '../types';

interface ActivityItemProps {
  record: ActivityRecord;
}

export function ActivityItem({ record }: ActivityItemProps) {
  const categoryInfo = CATEGORIES[record.category];
  
  const getDuration = () => {
    if (!record.endTime) return '进行中';
    const diff = new Date(record.endTime).getTime() - new Date(record.startTime).getTime();
    const minutes = Math.floor(diff / 1000 / 60);
    const hours = Math.floor(minutes / 60);
    const remainingMins = minutes % 60;
    
    if (hours > 0) return `${hours}h ${remainingMins}m`;
    return `${minutes}m`;
  };

  return (
    <div className="group bg-white dark:bg-gray-900 p-4 rounded-2xl border border-gray-100/50 dark:border-gray-800/50 hover:shadow-md hover:border-gray-200 dark:hover:border-gray-700 transition-all duration-300 flex gap-4">
      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${categoryInfo.color} group-hover:scale-110 transition-transform duration-300`}>
        <categoryInfo.icon size={24} />
      </div>
      
      <div className="flex-1 min-w-0 flex flex-col justify-center">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold text-gray-900 dark:text-gray-100 truncate">
            {record.description || categoryInfo.label}
          </h4>
          <span className="font-mono text-sm font-bold text-gray-700 dark:text-gray-300 flex-shrink-0">
            {getDuration()}
          </span>
        </div>
        
        <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-500 dark:text-gray-400">
          <div className="flex items-center gap-1">
            <Clock size={12} />
            <span>
              {format(new Date(record.startTime), 'HH:mm')} 
              {record.endTime && ` - ${format(new Date(record.endTime), 'HH:mm')}`}
            </span>
          </div>
          
          {record.tags && record.tags.length > 0 && (
            <div className="flex items-center gap-1 truncate">
              <Tag size={12} />
              <span className="truncate">{record.tags.join(', ')}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}