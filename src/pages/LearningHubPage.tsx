/**
 * 学习资源聚合页 — 整合教材学习、知识图谱、资料库、知识问答入口
 */
import { useNavigate } from 'react-router-dom';
import { BookOpen, Network, GraduationCap, MessageCircle, ArrowLeft, ChevronRight } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { cn } from '@/utils/cn';

interface HubCardDef {
  path: string;
  icon: typeof BookOpen;
  label: string;
  desc: string;
  color: 'purple' | 'sky' | 'amber' | 'emerald';
}

const HUB_CARDS: HubCardDef[] = [
  {
    path: ROUTES.TEXTBOOK,
    icon: BookOpen,
    label: '教材学习',
    desc: '章节导航 · PDF 阅读 · 本节练习',
    color: 'purple',
  },
  {
    path: ROUTES.KNOWLEDGE,
    icon: Network,
    label: '知识图谱',
    desc: '知识点掌握度 · 热力图 · 薄弱分析',
    color: 'sky',
  },
  {
    path: ROUTES.MATERIALS,
    icon: GraduationCap,
    label: '资料库',
    desc: '学习资料管理 · 快速笔记 · 分类筛选',
    color: 'amber',
  },
  {
    path: ROUTES.KNOWLEDGE_QA,
    icon: MessageCircle,
    label: '知识问答',
    desc: 'RAG 增强 · 教材知识点智能问答',
    color: 'emerald',
  },
];

const COLOR_MAP: Record<HubCardDef['color'], { bg: string; iconBg: string; iconColor: string; border: string; hoverBorder: string }> = {
  purple: {
    bg: 'bg-purple-50/60 dark:bg-purple-950/20',
    iconBg: 'bg-purple-500/15',
    iconColor: 'text-purple-600 dark:text-purple-400',
    border: 'border-purple-200/60 dark:border-purple-900/40',
    hoverBorder: 'hover:border-purple-400/80',
  },
  sky: {
    bg: 'bg-sky-50/60 dark:bg-sky-950/20',
    iconBg: 'bg-sky-500/15',
    iconColor: 'text-sky-600 dark:text-sky-400',
    border: 'border-sky-200/60 dark:border-sky-900/40',
    hoverBorder: 'hover:border-sky-400/80',
  },
  amber: {
    bg: 'bg-amber-50/60 dark:bg-amber-950/20',
    iconBg: 'bg-amber-500/15',
    iconColor: 'text-amber-600 dark:text-amber-400',
    border: 'border-amber-200/60 dark:border-amber-900/40',
    hoverBorder: 'hover:border-amber-400/80',
  },
  emerald: {
    bg: 'bg-emerald-50/60 dark:bg-emerald-950/20',
    iconBg: 'bg-emerald-500/15',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    border: 'border-emerald-200/60 dark:border-emerald-900/40',
    hoverBorder: 'hover:border-emerald-400/80',
  },
};

export function LearningHubPage() {
  const navigate = useNavigate();

  return (
    <div className="p-6 space-y-5 pb-8 max-w-[1200px] mx-auto">
      {/* 返回按钮 + 标题 */}
      <div className="animate-fade-in-up" style={{ animationFillMode: 'both' }}>
        <button
          onClick={() => navigate(ROUTES.DASHBOARD)}
          className="flex items-center gap-1.5 text-caption-bold transition-colors hover:opacity-70 mb-3"
          style={{ color: 'var(--color-steel)' }}
        >
          <ArrowLeft size={16} />
          返回我的数据
        </button>
        <h1 className="text-xl font-bold" style={{ color: 'var(--color-ink)' }}>
          学习资源
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--color-steel)' }}>
          教材阅读、知识图谱、资料库与智能问答的统一入口
        </p>
      </div>

      {/* 内容板块卡片网格 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {HUB_CARDS.map((card, idx) => {
          const Icon = card.icon;
          const c = COLOR_MAP[card.color];
          return (
            <button
              key={card.path}
              onClick={() => navigate(card.path)}
              className={cn(
                'group relative overflow-hidden rounded-2xl p-5 text-left transition-all duration-300',
                'border-2 hover:translate-y-[-2px] hover:shadow-lg active:scale-[0.99]',
                c.bg, c.border, c.hoverBorder,
              )}
              style={{ animationDelay: `${idx * 60}ms`, animationFillMode: 'both' }}
            >
              <div className="flex items-start gap-4">
                <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0', c.iconBg)}>
                  <Icon size={22} className={c.iconColor} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-base font-bold" style={{ color: 'var(--color-ink)' }}>
                      {card.label}
                    </h3>
                    <ChevronRight size={14} className="opacity-0 group-hover:opacity-70 transition-opacity" style={{ color: 'var(--color-steel)' }} />
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--color-steel)' }}>
                    {card.desc}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
