# DayTrack · 行迹录 (Development Progress)

> 一款专注个人行为监控与时间管理的桌面级 Web 应用

---

## 🚀 当前进度 (Current Progress)

我们已经完成了核心迭代的 **阶段 4**，目前应用已具备完整的数据闭环能力：

1.  **行为记录系统**：支持分类记录、描述添加，并持久化存储至本地数据库。
2.  **番茄专注引擎**：沉浸式计时器，支持专注/短休/长休切换，并与记录系统自动联动。
3.  **真实数据统计**：基于 IndexedDB 的实时时长计算、分类分布统计及效率分析。

---

## 🛠️ 工作原理深度解析

### 1. 数据流转架构 (The Data Flow)
DayTrack 遵循 **"State -> DB -> UI"** 的单向数据流原则：
-   **Zustand (Store)**：作为应用的「大脑」，负责管理内存中的实时状态（如当前计时、今日活动列表）。
-   **Dexie.js (Database)**：作为应用的「长期记忆」，封装了浏览器原生的 IndexedDB，确保数据在刷新后依然存在。
-   **React (UI)**：作为「感官」，监听 Zustand 中的状态变化并实时渲染界面。

### 2. 核心模块原理
-   **计时器原理**：利用 `setInterval` 每秒触发 Zustand 中的 `tick` action，通过计算 `Date.now()` 与 `startTime` 的差值来保证时间的绝对准确，避免 JS 线程阻塞导致的计时误差。
-   **自动化联动**：当番茄钟开启时，Store 会自动触发 `startActivity`；当番茄结束时，自动调用 `stopActivity` 将数据写入 Dexie。

---

## 🧪 测试与调试 (Testing & Debugging)

作为开发者，你需要掌握以下技巧来确保应用的稳定性：

### 1. 调试技巧 (The "Detective" Work)
-   **React DevTools**：安装 Chrome 插件，观察组件的 Props 和 State，查看哪个组件触发了不必要的重渲染。
-   **Console Logging 艺术**：不要只写 `console.log(data)`，试着写 `console.table(activities)` 来以表格形式查看复杂的数组数据。
-   **Network & Application 面板**：在浏览器 F12 的 `Application` -> `IndexedDB` 中，你可以直接看到 DayTrack 存储在本地的原始数据。



---

## 📅 下一步计划 (Next Steps)

> 完整计划文档：`docs/superpowers/plans/2026-03-31-daytrack-phases-5-7.md`

### 🧪 阶段 5：自动化测试

- [ ] **Task 1**：安装 Vitest + Testing Library，配置 jsdom 测试环境
- [ ] **Task 2**：抽取 `timeUtils.ts`（formatTime / formatTotalTime）并编写单元测试
- [ ] **Task 3**：抽取 `statsUtils.ts`（calculateStats）并编写单元测试，简化 Store
- [ ] **Task 4**：为 `usePomodoroStore` 编写单元测试（7 个用例）
- [ ] **Task 5**：为 `useActivityStore` 编写单元测试（mock Dexie，4 个用例）

### 🎨 阶段 6：体验优化

- [ ] **Task 6**：开启 Tailwind `darkMode: 'class'` 策略
- [ ] **Task 7**：创建持久化 `useThemeStore`（含测试）
- [ ] **Task 8**：App.tsx 添加深色样式 + 月亮/太阳切换按钮
- [ ] **Task 9**：所有子组件（PomodoroTimer、RecordPanel、ActivityItem、ActiveTask）添加 dark: 样式
- [ ] **Task 10**：实现键盘快捷键 hook（Space 暂停/继续 / N 新记录 / Esc 关闭，含测试）

### 🚀 阶段 7：部署

- [ ] **Task 11**：本地生产构建验证（`npm run build` 无报错）
- [ ] **Task 12**：Vercel CLI 一键部署，README 记录在线地址

###  项目目录结构

```
DayTrack/
├── public/                  # 静态资源：图标、HTML 模板等无需编译的文件
├── src/
│   ├── assets/              # 图片、字体、全局样式表（CSS/Sass）
│   ├── components/          # 可复用 UI 组件（不含业务逻辑）
│   ├── pages/               # 页面级组件：首页、统计页、设置页
│   ├── hooks/               # 自定义 Hook：封装倒计时、数据库查询等可复用逻辑
│   ├── store/               # Zustand Store：全局运行时状态
│   │   └── useActivityStore.ts
│   ├── types/               # TypeScript 类型定义
│   │   └── index.ts
│   ├── utils/               # 工具函数：日期格式化、时长计算等纯函数
│   ├── services/            # 数据层：Dexie 数据库实例与表结构定义
│   ├── App.tsx              # 根组件，负责路由与整体布局
│   └── main.tsx             # 入口文件，将应用挂载到 DOM
├── .gitignore
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

> `components/`、`pages/`、`hooks/`、`utils/`、`services/` 为规划目录，将随功能开发逐步建立。