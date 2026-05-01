interface SubjectTabsProps {
  subjects: { id: string; name: string }[];
  selected: string | null;
  onSelect: (id: string) => void;
  gradientMap: Record<string, string>;
}

const SUBJECT_ICONS: Record<string, string> = {
  'data-structure': '📊',
  'operating-system': '💻',
  'computer-organization': '🔧',
  'computer-network': '🌐',
};

export function SubjectTabs({ subjects, selected, onSelect, gradientMap }: SubjectTabsProps) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {subjects.map((s) => {
        const isActive = selected === s.id;
        const grad = gradientMap[s.id] || 'from-gray-500 to-gray-600';
        return (
          <button
            key={s.id}
            onClick={() => onSelect(s.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
              isActive
                ? `bg-gradient-to-r ${grad} text-white shadow-md`
                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 border border-gray-100 dark:border-gray-800'
            }`}
          >
            <span>{SUBJECT_ICONS[s.id] || '📚'}</span>
            <span>{s.name}</span>
          </button>
        );
      })}
    </div>
  );
}
