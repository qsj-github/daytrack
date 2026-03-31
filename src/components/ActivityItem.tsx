import { format } from 'date-fns';
import { ActivityRecord, CATEGORIES } from '../types';

interface ActivityItemProps {
  record: ActivityRecord;
}

export function ActivityItem({ record }: ActivityItemProps) {
  const category = CATEGORIES[record.category];
  const Icon = category.icon;
  
  const durationInMinutes = record.endTime 
    ? Math.round((new Date(record.endTime).getTime() - new Date(record.startTime).getTime()) / 60000)
    : 0;

  return (
    <div className="flex items-center gap-4 p-4 bg-white rounded-xl border border-gray-100 hover:shadow-sm transition-shadow">
      <div className={`p-3 rounded-lg ${category.color}`}>
        <Icon size={20} />
      </div>
      
      <div className="flex-1 min-w-0">
        <h4 className="font-medium text-gray-800 truncate">
          {record.description || category.label}
        </h4>
        <p className="text-xs text-gray-400 mt-0.5">
          {format(new Date(record.startTime), 'HH:mm')} - {record.endTime ? format(new Date(record.endTime), 'HH:mm') : '进行中'}
        </p>
      </div>

      <div className="text-right">
        <span className="text-sm font-semibold text-gray-600">
          {durationInMinutes} <span className="text-[10px] font-normal text-gray-400 uppercase tracking-wider ml-0.5">min</span>
        </span>
      </div>
    </div>
  );
}
