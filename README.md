# DayTrack · 行迹录

> 一款专注个人行为监控与时间管理的桌面级 Web 应用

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
│   │   ├── BlockEditor.tsx      # BlockNote 富文本编辑器（含 [[页面链接]] 支持）
│   │   ├── DailySnapshot.tsx    # 每日数据快照卡片
│   │   ├── PomodoroTimer.tsx    # 番茄钟计时器
│   │   ├── RecordPanel.tsx      # 新增记录弹窗
│   │   ├── Sidebar.tsx          # 侧边导航栏
│   │   ├── TagBadge.tsx         # 标签徽章组件
│   │   ├── TaskBoard.tsx        # 看板视图
│   │   ├── TaskFilter.tsx       # 任务筛选器（状态/优先级/标签/截止日期）
│   │   ├── TaskFormModal.tsx    # 任务创建/编辑弹窗
│   │   ├── TaskItem.tsx         # 任务项组件
│   │   ├── TaskKanban.tsx      # 看板面板
│   │   ├── TaskList.tsx         # 列表视图
│   │   └── TemplateSelector.tsx # 文档模板选择器
│   ├── pages/                  # 页面级组件
│   │   ├── TodayPage.tsx        # 今日页面（首页）
│   │   ├── StatsPage.tsx        # 统计页面
│   │   ├── TasksPage.tsx        # 任务管理页面
│   │   ├── JournalPage.tsx      # 日记页面（含标签筛选 + 搜索）
│   │   └── DocPage.tsx          # 文档页面
│   ├── store/                  # Zustand 状态管理
│   │   ├── useActivityStore.ts  # 行为记录 Store
│   │   ├── useJournalStore.ts   # 日记 Store
│   │   ├── usePageStore.ts      # 页面 Store（含标签 + 搜索筛选）
│   │   ├── usePomodoroStore.ts  # 番茄钟 Store
│   │   ├── useTaskStore.ts      # 任务 Store（含标签 CRUD）
│   │   └── useThemeStore.ts     # 主题 Store
│   ├── lib/
│   │   └── db.ts                # Dexie 数据库定义（含多版本迁移）
│   ├── types/
│   │   └── index.ts             # TypeScript 类型定义
│   ├── utils/                   # 工具函数
│   │   ├── cn.ts               # className 合并工具
│   │   ├── dbErrorToast.ts     # 数据库错误提示
│   │   ├── statsUtils.ts       # 统计计算工具
│   │   └── timeUtils.ts        # 时间格式化工具
│   ├── App.tsx                  # 根组件（路由 + 布局）
│   └── main.tsx                 # 入口文件
├── docs/                       # 文档
├── server/                     # 后端（规划中）
│   ├── prisma/                 # Prisma schema
│   └── src/                    # Express API
├── vitest.config.ts            # Vitest 配置
├── tailwind.config.js          # Tailwind 配置
├── vite.config.ts              # Vite 配置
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

### 2. 番茄钟计时原理

使用 `setInterval` 每秒触发 `tick` action，通过计算 `Date.now()` 与 `startTime` 的差值保证时间绝对准确，避免 JS 线程阻塞导致的计时误差。

### 3. 自动化联动

- 番茄钟开启 → 自动 `startActivity`
- 番茄钟结束 → 自动 `stopActivity` 写入 Dexie

### 4. 标签系统原理

**Dexie 多值索引**：`*tags` 字段支持数组查询
```typescript
db.version(4).stores({
  tasks: 'id, status, priority, dueDate, createdAt, *tags',
  tags: '++id, name, color',
  pages: 'id, type, parentId, taskId, date, createdAt, *tags'
});
```

**Zustand getState() 模式**：避免闭包陷阱
```typescript
// ❌ 错误：直接使用 state.pages，闭包捕获旧值
const { pages } = usePageStore();

// ✅ 正确：在事件处理函数中获取最新数据
const { pages } = usePageStore.getState();
```

### 5. 事件监听器内存泄漏修复

BlockEditor 组件使用 `useCallback` + `useEffect` 清理模式：
```typescript
useEffect(() => {
  container.addEventListener('input', handleInput);
  return () => container.removeEventListener('input', handleInput);
}, [editor, showLinkMenu, updateQuery]);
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

---

## 已完成功能

### Phase 1-4：核心功能
- [x] 行为记录系统（分类/描述/标签）
- [x] 番茄专注引擎（专注/短休/长休）
- [x] 统计页面（时长/分类分布）
- [x] 深色模式

### 扩展 1：任务系统标签 + 筛选
- [x] TaskTag 接口定义
- [x] 标签 CRUD（createTag/deleteTag）
- [x] 任务标签关联（addTagToTask/removeTagFromTask）
- [x] 多维筛选（状态/优先级/标签/截止日期）
- [x] OR 逻辑标签筛选
- [x] 截止日期计算（本周/已过期）

### 扩展 2：日记系统标签 + 搜索
- [x] 页面标签字段（Page.tags）
- [x] 标签筛选 + 搜索栏
- [x] 筛选结果列表
- [x] 标签频率统计
- [x] BlockEditor [[页面链接]] 功能修复
- [x] 事件监听器内存泄漏修复

### 扩展 3-5：规划中
- [ ] 扩展 3：云端同步（后端 API + PostgreSQL）
- [ ] 扩展 4：多用户协作 + 权限控制
- [ ] 扩展 5：BlockEditor 页面链接增强

---

## 下一步计划

### 扩展 3：云端同步
```
目标：实现后端 API + PostgreSQL 数据库，支持数据云端同步
技术栈：Node.js + Express + Prisma + PostgreSQL
```

**待完成**：
- 创建 `server/` 目录结构
- 设计 Prisma Schema（User/Task/Tag/Page/Journal 模型）
- 实现 RESTful API 端点
- 编写数据同步逻辑（CRUD 冲突处理）

### 扩展 4：多用户协作
```
目标：支持多用户协作 + 权限控制
技术栈：JWT 认证 + RBAC 权限模型
```

### 扩展 5：BlockEditor 增强
```
目标：[[页面链接]] 功能增强
- 实时保存页面标题到编辑器
- 页面链接预览卡片
- 反向链接（Backlinks）功能
```

---

## 开发命令

```bash
npm run dev      # 开发服务器
npm run build    # 生产构建
npm run preview  # 预览构建结果
npm run test     # 运行测试
npm run lint     # ESLint 检查
```
