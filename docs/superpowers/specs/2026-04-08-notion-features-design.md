# DayTrack · Notion 功能扩展设计

**日期**：2026-04-09
**状态**：已完成
**作者**：与 Claude 协作

---

## 一、背景与目标

DayTrack 当前已完成阶段 1-5（行为记录、番茄钟、统计、测试、深色模式），核心数据闭环完整。本次扩展仿照 Notion 引入：

| 功能 | 说明 |
|------|------|
| 任务数据库 | 轻量任务管理，与番茄钟松耦合 |
| 日志页面 | 基于块编辑器的每日记录 |
| 多维度看板 | 任务支持列表/看板双视图 |
| 页面嵌套 | 文档支持父子关系，侧边栏树形导航 |
| 页面搜索 | 全局搜索所有页面 |
| 页面模板 | 新建文档时可选择预设模板 |

---

## 二、技术选型

| 模块 | 选型 | 理由 |
|------|------|------|
| 块编辑器 | BlockNote | Notion-like 体验，开箱即用 |
| 数据存储 | Dexie.js | IndexedDB 封装 |
| 状态管理 | Zustand | 轻量级全局状态 |
| 路由 | React Router v6 | 业界标准 |
| 拖拽 | @dnd-kit/core | 现代化拖拽库 |

---

## 三、数据层设计

### 核心表结构

```typescript
// 页面
interface Page {
  id: string;
  title: string;
  type: 'journal' | 'doc';
  parentId: string | null;  // 最多 2 层嵌套
  date: string | null;      // 仅 journal
  createdAt: number;
  updatedAt: number;
}

// 任务
interface Task {
  id: string;
  title: string;
  status: 'todo' | 'in-progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  dueDate: string | null;
  totalFocusTime: number;
  createdAt: number;
  updatedAt: number;
}
```

---

## 四、状态管理

| Store | 职责 |
|-------|------|
| `useTaskStore` | 任务 CRUD、筛选、专注时长累计 |
| `usePageStore` | 页面树结构、搜索、展开状态 |
| `useJournalStore` | 日志页面加载/保存 |
| `usePomodoroStore` | 番茄钟 + 任务关联 |

---

## 五、路由映射

| 路径 | 组件 | 说明 |
|------|------|------|
| `/` | TodayPage | 今日首页 |
| `/stats` | StatsPage | 统计页 |
| `/tasks` | TasksPage | 任务数据库 |
| `/journal/:date?` | JournalPage | 日志页面 |
| `/doc/:id` | DocPage | 文档页面 |

---

## 六、文件清单

### 新建文件
```
src/store/useTaskStore.ts         # 任务 Store
src/store/usePageStore.ts         # 页面 Store
src/store/useJournalStore.ts      # 日志 Store
src/pages/TasksPage.tsx           # 任务页面
src/pages/JournalPage.tsx         # 日志页面
src/pages/DocPage.tsx             # 文档页面
src/components/TaskList.tsx       # 任务列表
src/components/TaskItem.tsx       # 任务项
src/components/TaskFormModal.tsx  # 任务表单弹窗
src/components/DailySnapshot.tsx  # 日志快照卡片
src/components/BlockEditor.tsx    # BlockNote 编辑器封装
src/components/Sidebar.tsx        # 侧边栏（页面树）
src/components/TaskKanban.tsx     # 看板视图
```

---

## 七、编辑器交互增强设计

**日期**：2026-04-10
**状态**：✅ 已验证完成

### 7.1 背景

BlockEditor 当前仅做基础封装，通过启用 BlockNote 原生功能，实现 Notion 式的块操作菜单和嵌套结构。

### 7.2 功能一：块操作菜单（SideMenu）

鼠标悬停在块左侧时自动出现 SideMenu，包含两个核心控件：

**`+` 按钮（添加块）**
- 点击后弹出格式菜单，与 `/` 斜杠菜单内容一致
- 菜单包含：段落、标题（H1/H2/H3）、无序列表、有序列表、待办列表、引用块、分割线、代码块
- 选择后在该块**下方**插入新块
- 新块自动获得焦点，可直接开始输入

**`⋮⋮` 拖拽手柄（移动块）**
- 鼠标按住拖拽，可移动块到任意位置
- 拖拽时显示蓝色插入指示线，指示放置位置
- 支持跨块类型拖拽（如把段落拖到列表中）

**键盘快捷键**

| 操作 | 快捷键 | 说明 |
|------|--------|------|
| 删除块 | `Delete` / `Backspace` | 选中空块时删除 |
| 复制块 | `Ctrl+C` → `Ctrl+V` | 复制当前块到目标位置 |
| 转换类型 | `/` | 输入斜杠后弹出块类型选择菜单 |
| 撤销 | `Ctrl+Z` | 撤销上一步操作 |

### 7.3 功能二：嵌套结构（Tab 缩进）

列表块支持通过键盘快捷键进行层级缩进，实现树状嵌套结构。

**快捷键**

| 快捷键 | 行为 |
|--------|------|
| `Tab` | 将当前块缩进为上一个块的子块 |
| `Shift+Tab` | 取消缩进，将子块提升为父级兄弟 |

**适用块类型**

| 块类型 | 支持 Tab 缩进 | 支持无限层级 |
|--------|:---:|:---:|
| 无序列表 (-) | ✅ | ✅ |
| 有序列表 (1.) | ✅ | ✅ |
| 待办列表 ([ ]) | ✅ | ✅ |
| 段落 | ❌ | ❌ |
| 标题 (H1-H3) | ❌ | ❌ |

**嵌套示例**

```
- 项目计划              ← 顶层列表
  - 前端开发            ← Tab 缩进为子项
    - 搭建项目框架      ← 再次 Tab，二级子项
    - 实现核心功能
  - 后端开发
  - 测试部署
```

### 7.4 实现计划

**无需代码改动**。当前 `BlockEditor.tsx` 已使用 BlockNoteView 默认配置，SideMenu 和 Tab 缩进均为默认启用状态。

**验证结果** (2026-04-10)：
- ✅ 所有测试通过 (24/24)
- ✅ BlockNote v0.47.3 已安装
- ✅ SideMenu 默认启用（添加块 `+` 按钮 + 拖拽手柄 `⋮⋮`）
- ✅ Tab/Shift+Tab 缩进对列表块默认生效
- ✅ `/` 斜杠菜单默认启用
- ✅ 深色模式 CSS 变量适配完成

### 7.5 用户操作指南

| 想做什么 | 怎么做 |
|----------|--------|
| 在块之间插入新块 | 悬停块左侧，点击 `+`，选择类型 |
| 移动块位置 | 悬停块左侧，拖拽手柄 |
| 把列表项变成子项 | 光标放在列表项上，按 `Tab` |
| 取消子项缩进 | 光标放在列表项上，按 `Shift+Tab` |
| 删除块 | 选中块内容后按 `Delete` |
| 复制块 | `Ctrl+C` 复制，`Ctrl+V` 粘贴 |
| 切换块类型 | 输入 `/`，从菜单选择 |

---

## 八、不在本次范围内

- 任务日历视图
- 任务子任务 / 依赖关系
- 日志页面跨页引用
- 数据导出（JSON/PDF）
- 多人实时协作

---

