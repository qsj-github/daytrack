/**
 * ═══════════════════════════════════════════════════════════
 *  考试分类配置（一级分类 → 科目组 → 具体科目）
 * ═══════════════════════════════════════════════════════════
 *
 *  层级关系：
 *  ┌─────────────┐
 *  │  ExamCategory │  ← 考研 / 考公 / 考证 ...
 *  ├─────────────┤
 *  │  SubjectGroup  │  ← 408计算机 / 数学 / 行测 ...
 *  ├─────────────┤
 *  │   Subject      │  ← 数据结构 / 操作系统 / ...
 *  └─────────────┘
 *
 *  新增考试类型只需在 CATEGORIES 数组里追加一项即可。
 */

export interface ExamSubject {
  id: string;
  name: string;
  icon: string;
}

export interface SubjectGroup {
  id: string;
  name: string;
  description: string;
  subjects: ExamSubject[];
}

export interface ExamCategory {
  id: string;
  name: string;
  icon: string;
  gradient: string;
  description: string;
  groups: SubjectGroup[];
}

export const CATEGORIES: ExamCategory[] = [
  {
    id: 'postgraduate',
    name: '考研',
    icon: '🎓',
    gradient: 'from-blue-500 to-cyan-500',
    description: '研究生入学考试 · 学术深造',
    groups: [
      {
        id: 'pg-408',
        name: '408 计算机',
        description: '计算机学科专业基础综合（统考）',
        subjects: [
          { id: 'data-structure', name: '数据结构', icon: '📊' },
          { id: 'operating-system', name: '操作系统', icon: '💻' },
          { id: 'computer-organization', name: '计算机组成原理', icon: '🔧' },
          { id: 'computer-network', name: '计算机网络', icon: '🌐' },
        ],
      },
    ],
  },
  {
    id: 'civil-service',
    name: '考公',
    icon: '🏛️',
    gradient: 'from-amber-500 to-orange-500',
    description: '公务员考试 · 国考/省考/选调',
    groups: [
      {
        id: 'cs-admin',
        name: '行政能力测试',
        description: '行测五大模块全覆盖',
        subjects: [
          { id: 'cs-quantitative', name: '数量关系', icon: '🔢' },
          { id: 'cs-verbal', name: '言语理解', icon: '📝' },
          { id: 'cs-judgment', name: '判断推理', icon: '🧩' },
          { id: 'cs-data-analysis', name: '资料分析', icon: '📈' },
          { id: 'cs-common-sense', name: '常识判断', icon: '📚' },
        ],
      },
      {
        id: 'cs-essay',
        name: '申论',
        description: '申论写作与综合分析',
        subjects: [
          { id: 'cs-essay-writing', name: '申论写作', icon: '✍️' },
        ],
      },
    ],
  },
];

export function getCategoryById(id: string): ExamCategory | undefined {
  return CATEGORIES.find(c => c.id === id);
}

export function getGroupById(categoryId: string, groupId: string): SubjectGroup | undefined {
  const category = getCategoryById(categoryId);
  return category?.groups.find(g => g.id === groupId);
}

export function getAllSubjectsFromCategory(categoryId: string): ExamSubject[] {
  const category = getCategoryById(categoryId);
  if (!category) return [];
  return category.groups.flatMap(g => g.subjects);
}
