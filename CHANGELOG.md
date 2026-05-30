# Changelog

## [Unreleased] — 2026-05-30

### 新增

| 功能 | 文件 | 说明 |
|------|------|------|
| 知识图谱组件 | `src/components/KnowledgeGraph.tsx` | 基于 @antv/g6 v5 的交互式知识图谱，force 布局 + 防重叠；数据驱动节点颜色（proficiency <50 红 / >=50 绿）；边类型区分（DEPENDS 灰色实线 / CROSS_SUBJECT 蓝色虚线带箭头）；蚂蚁线流动动画（rAF + lineDashOffset）；hover/selected 状态样式；React 侧边栏联动（熟练度/进度条/复习任务/专项练习按钮）；侧边栏平滑过渡动画；resize 自适应 + Strict Mode 安全清理 |
| 侧边栏知识图谱入口 | `src/components/Sidebar.tsx` | 新增 `/knowledge` 路由，Network 图标 |
| 错题本一键导入知识库 | `src/pages/WrongNoteSummaryPage.tsx` | AI 总结结果可一键保存为笔记 + 创建资料库条目，关联 `aiNoteId` |

### 优化

| 文件 | 变更 |
|------|------|
| `src/components/WrongRecordCard.tsx` | 题目从 ID 改为实际文本（`getQuestionById`）；错误答案删除线样式；正确答案浅绿背景高亮；字体加粗 |
| `src/pages/WrongNoteSummaryPage.tsx` | 题目文本加粗；答案样式与 WrongRecordCard 统一（删除线 + 背景高亮） |
| `src/pages/PracticePage.tsx` | 页面 padding p-6→p-8；章节网格 gap-2→gap-3，按钮 padding 增加；题号网格 gap-1.5→gap-2，按钮高度 h-8→h-9 |

### 依赖

- 新增 `@antv/g6@^5.1.1`

---

## 2026-05-23 — 刷题首页 Bento Dashboard 重设计

### 新增组件

| 组件 | 文件 | 说明 |
|------|------|------|
| `HeroSection` | `src/components/HeroSection.tsx` | 欢迎区 + 今日刷题量/正确率/连续打卡天数 |
| `ProgressRingCard` | `src/components/ProgressRingCard.tsx` | SVG 环形进度条 + 章节完成列表 + 二轮突破按钮 |
| `BentoActionCard` | `src/components/BentoActionCard.tsx` | 通用操作卡片（错题本/补弱计划/模拟考试/成绩趋势） |
| `ContinueLearningBar` | `src/components/ContinueLearningBar.tsx` | 继续学习条，定位第一个未完成章节 + 进度条 |
| `KnowledgeMap` | `src/components/KnowledgeMap.tsx` | 章节知识地图节点图（✓已完成/▶进行中/⬜未开始） |
| `MockExamTrend` | `src/components/MockExamTrend.tsx` | 最近 6 次模考成绩柱状图 + 统计摘要 |

### 修改文件

- **`src/pages/PracticePage.tsx`** — 首页区域重写为 Bento Dashboard 布局（12 列网格）
  - 左侧 4 列：环形进度卡片
  - 右侧 8 列：2×2 操作卡片网格
  - 继续学习条 + 知识地图 + 模考趋势纵向排列
  - 新增 `HeroSection`、`ProgressRingCard` 等 6 个组件的 import

### 设计规范（参考 `plan.md`）

- 12 列网格布局，卡片圆角 + 阴影
- CSS 自定义属性统一主题色（`--color-primary`、`--card-tint-*`）
- 科目专属配色：数据结构蓝 / 组成原理绿 / 操作系统紫 / 计算机网络红
- 环形进度 SVG 动画（`strokeDasharray` + `transition`）
- 知识地图节点图，每行 5 个节点 + 箭头连接

## 2026-05-23 — 知识地图布局修复 + 章节完成计算修正

### 修复

| 问题 | 文件 | 修复方式 |
|------|------|----------|
| 知识地图末行不满时宽度不齐 | `src/components/KnowledgeMap.tsx` | 去掉手动 `ROW_SIZE=6` 切片，改用 CSS Grid `repeat(6, 1fr)`，末行空位用 `<div>` 占位 |
| 章节完成计算错误：未答完也标记完成 | `src/store/usePracticeStore.ts` | `finishPractice()` 新增 `answeredCount === questions.length` 校验，答完全部题才标记完成 |

### 新增

| 功能 | 文件 | 说明 |
|------|------|------|
| 重置章节进度 | `src/store/useStudyProgressStore.ts` | 新增 `resetCompletedChapters(subject)` 清空已完成列表 |
| 重置按钮 | `src/components/ProgressRingCard.tsx` | 底部"重置章节进度"按钮，有已完成章节时显示 |
| 重置入口 | `src/pages/PracticePage.tsx` | 传递 `onResetProgress` 回调到 ProgressRingCard |

## 2026-05-23 — 收藏与标记功能持久化

### 新增

| 功能 | 文件 | 说明 |
|------|------|------|
| 收藏/标记数据表 | `src/lib/db.ts` | Dexie v13 新增 `questionMarks` 表，索引 `questionId, userId, type, subject` |
| 收藏/标记 Store | `src/store/useQuestionMarkStore.ts` | 新增持久化 Store：`fetchAll`、`isMarked`、`getMarkedIds`、`toggleMark`、`getMarksByType` |
| 类型定义 | `src/types/index.ts` | 新增 `QuestionMarkType`（`bookmark`/`marked`）和 `QuestionMark` 接口 |
| 首页展示 | `src/pages/PracticePage.tsx` | Dashboard 新增"收藏题目"和"标记题目"卡片，显示计数和最近条目 |

### 修改

| 文件 | 变更 |
|------|------|
| `src/store/usePracticeStore.ts` | `toggleBookmark`/`toggleMark` 改为异步调用 `useQuestionMarkStore` 持久化；4 个 `start*Practice` 函数启动时加载已持久化的收藏/标记 ID |
| `src/components/ProgressRingCard.tsx` | 重置按钮改用红色边框 + 确认对话框 |
