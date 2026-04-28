# DayTrack · 行迹录

> 一款专注个人行为监控与时间管理的桌面级 Web 应用，集成 AI 学习辅助与游戏化经验系统

---

## 项目结构

```
DayTrack/
├── public/                      # 静态资源
├── src/
│   ├── assets/                  # 图片、字体
│   ├── components/              # 可复用 UI 组件
│   │   ├── ActiveTask.tsx       # 当前专注任务卡片
│   │   ├── ActivityItem.tsx     # 日志项组件
│   │   ├── AiPracticePanel.tsx  # AI 练习题面板
│   │   ├── AiSummaryPanel.tsx   # AI 摘要面板
│   │   ├── BlockEditor.tsx      # BlockNote 富文本编辑器（含 [[页面链接]] 支持）
│   │   ├── DailySnapshot.tsx    # 每日数据快照卡片
│   │   ├── LearningPathView.tsx # 学习路径视图
│   │   ├── MaterialCard.tsx     # 学习资料卡片
│   │   ├── MermaidDiagram.tsx   # Mermaid 脑图渲染
│   │   ├── PomodoroTimer.tsx    # 番茄钟计时器
│   │   ├── RecordPanel.tsx      # 新增记录弹窗
│   │   ├── Sidebar.tsx          # 侧边导航栏
│   │   ├── TagBadge.tsx         # 标签徽章组件
│   │   ├── TaskBoard.tsx        # 看板视图
│   │   ├── TaskFilter.tsx       # 任务筛选器（状态/优先级/标签/截止日期）
│   │   ├── TaskFormModal.tsx    # 任务创建/编辑弹窗
│   │   ├── TaskItem.tsx         # 任务项组件
│   │   ├── TaskKanban.tsx       # 看板面板
│   │   ├── TaskList.tsx         # 列表视图
│   │   ├── TemplateSelector.tsx # 文档模板选择器
│   │   └── XPProgressCard.tsx   # 经验进度卡片（游戏化等级系统）
│   ├── pages/                   # 页面级组件
│   │   ├── TodayPage.tsx        # 今日页面（首页）
│   │   ├── StatsPage.tsx        # 统计页面
│   │   ├── TasksPage.tsx        # 任务管理页面
│   │   ├── JournalPage.tsx      # 日记页面（含标签筛选 + 搜索）
│   │   ├── MaterialsPage.tsx    # 学习资料管理页面
│   │   └── DocPage.tsx          # 文档页面
│   ├── store/                   # Zustand 状态管理
│   │   ├── useActivityStore.ts  # 行为记录 Store
│   │   ├── useAuthStore.ts      # 用户认证 Store
│   │   ├── useJournalStore.ts   # 日记 Store
│   │   ├── useMaterialStore.ts  # 学习资料 Store
│   │   ├── usePageStore.ts      # 页面 Store（含标签 + 搜索筛选）
│   │   ├── useSettingsStore.ts  # 应用设置 Store（AI 配置）
│   │   ├── useTaskStore.ts      # 任务 Store（含标签 CRUD）
│   │   ├── useThemeStore.ts     # 主题 Store
│   │   ├── useTrackerStore.ts   # 浏览器扩展追踪 Store
│   │   └── useXPStore.ts        # 经验值 Store
│   ├── services/                # 外部服务集成
│   │   ├── ai.ts                # AI API 集成（Claude/OpenAI/自定义）
│   │   └── contentExtractor.ts  # 内容提取（文章/PDF）
│   ├── lib/
│   │   └── db.ts                # Dexie 数据库定义（含多版本迁移）
│   ├── types/
│   │   └── index.ts             # TypeScript 类型定义
│   ├── utils/                   # 工具函数
│   │   ├── cn.ts                # className 合并工具
│   │   ├── dbErrorToast.ts      # 数据库错误提示
│   │   └── timeUtils.ts         # 时间格式化工具
│   ├── App.tsx                  # 根组件（路由 + 布局）
│   └── main.tsx                 # 入口文件
├── docs/                        # 文档
├── server/                      # 后端（规划中）
│   ├── prisma/                  # Prisma schema
│   └── src/                     # Express API
├── vitest.config.ts             # Vitest 配置
├── tailwind.config.js           # Tailwind 配置
├── vite.config.ts               # Vite 配置
└── package.json
```

---

## 核心模块原理

### 1. 数据架构：State -> DB -> UI

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Zustand   │ ←→  │  Dexie.js   │ ←→  │    React    │
│   (状态)     │     │ (IndexedDB) │     │    (UI)     │
└─────────────┘     └─────────────┘     └─────────────┘
```

- **Zustand**：应用的「大脑」，管理内存中的实时状态
- **Dexie.js**：封装 IndexedDB，作为「长期记忆」持久化存储
- **React**：监听 Zustand 状态变化，实时渲染界面

### 2. AI 集成架构

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│  AI Service  │ ←→  │ CORS Proxy   │ ←→  │  AI Provider │
│  (前端调用)   │     │ (可选代理)    │     │ Claude/OpenAI│
└──────────────┘     └──────────────┘     └──────────────┘
```

- 支持 Claude (Anthropic)、OpenAI、自定义 API 三种提供商
- 可选 CORS 代理解决浏览器跨域限制
- 统一的请求/响应格式适配层

### 3. 游戏化经验系统

```
学习行为 → XP 奖励 → 等级提升 → 解锁称号
   ↓
每日签到 +10 XP
学习时长 +1 XP/分钟
AI 摘要 +15 XP
AI 练习 +20 XP
连续学习奖励
```

等级体系：白袍新手(1) → 学徒(2-3) → 见习学者(4-5) → 知识行者(6-7) → 博学者(8-9) → 大贤者(10+) → 卓越导师(20+) → 传奇英雄(30+) → 神话大师(40+) → 至高圣者(50+)

### 4. 番茄钟计时原理

使用 `setInterval` 每秒触发 `tick` action，通过计算 `Date.now()` 与 `startTime` 的差值保证时间绝对准确，避免 JS 线程阻塞导致的计时误差。

### 5. 标签系统原理

**Dexie 多值索引**：`*tags` 字段支持数组查询
```typescript
db.version(4).stores({
  tasks: 'id, status, priority, dueDate, createdAt, *tags',
  tags: '++id, name, color',
  pages: 'id, type, parentId, taskId, date, createdAt, *tags'
});
```

---

## 技术栈

- **前端**：React 18 + TypeScript + Vite
- **状态管理**：Zustand
- **本地数据库**：Dexie.js (IndexedDB)
- **富文本编辑器**：BlockNote
- **样式**：Tailwind CSS
- **图标**：Lucide React
- **测试**：Vitest + Testing Library
- **路由**：React Router v7
- **日期处理**：date-fns
- **AI 集成**：Claude API / OpenAI API / 自定义端点
- **内容提取**：Readability.js (文章) / PDF.js (PDF)

---

## 已完成功能

### 核心功能
- [x] 行为记录系统（分类/描述/标签）
- [x] 番茄专注引擎（专注/短休/长休）
- [x] 统计页面（时长/分类分布）
- [x] 深色模式
- [x] 任务管理系统（看板/列表视图）
- [x] 日记系统（BlockNote 富文本编辑）
- [x] 标签系统（任务/页面标签 CRUD + 筛选）

### AI 学习辅助
- [x] AI 摘要生成（文章/PDF 内容提取 + 摘要）
- [x] AI 练习题生成（选择题/填空题/简答题）
- [x] Mermaid 脑图生成
- [x] 多 AI 提供商支持（Claude/OpenAI/自定义）
- [x] CORS 代理配置

### 游戏化系统
- [x] 经验值（XP）系统
- [x] 等级晋升（1-50 级，10 种称号）
- [x] 每日签到奖励
- [x] 连续学习天数追踪
- [x] 学习路径规划

### 学习资料管理
- [x] 文章/PDF 资料导入
- [x] 学习路径创建与管理
- [x] 资料状态追踪（未开始/进行中/已完成）
- [x] AI 笔记关联

### 用户系统
- [x] 本地用户认证（SHA-256 密码哈希）
- [x] 多用户支持
- [x] 管理员/普通用户角色

---

## 下一步计划

### 扩展 1：云端同步
- [ ] 后端 API + PostgreSQL 数据库
- [ ] 数据云端同步（CRUD 冲突处理）
- [ ] 用户账户系统

### 扩展 2：浏览器扩展集成
- [ ] 网站访问时间追踪
- [ ] 专注模式（限制非授权应用）
- [ ] 应用使用统计

### 扩展 3：付费功能
- [ ] AI 学习效果检测
- [ ] 个性化学习路径规划
- [ ] 阶段性成果报告

---

## 开发命令

```bash
npm run dev      # 开发服务器
npm run build    # 生产构建
npm run preview  # 预览构建结果
npm run test     # 运行测试
npm run lint     # ESLint 检查
```

---

## 环境变量

```env
# AI 配置（可在应用设置页面配置）
VITE_AI_PROVIDER=claude          # claude | openai | custom
VITE_AI_API_KEY=your-api-key     # API 密钥
VITE_AI_MODEL=claude-sonnet-4-20250514  # 模型名称
VITE_CORS_PROXY_URL=             # CORS 代理地址（可选）
```
