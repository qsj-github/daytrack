# DayTrack · 行迹录

> 考研 408 智能刷题平台 — 章节练习 · 错题基因诊断 · 三轮复习闭环 · AI 即时解析

---

## UI 风格

整体采用 **Notion 风格仪表盘** 布局，简洁克制、信息密度高。

| 区域 | 风格要点 |
|------|---------|
| **侧边栏** | 226px 固定宽度，图标 + 中文标签导航，内嵌 ⌘K 全局搜索，最近文档快查 |
| **刷题中心** | Banner + 4 科卡片网格 + 章节多列网格 + 模拟考成绩柱状图 |
| **错题本 / 补弱** | 基因标签底色卡片，颜色区分错误原因类型 |
| **题目卡片** | 纯白底色 + 微阴影，选项带选中/正确/错误三态高亮；支持图片、表格、代码块、KaTeX 公式混排 |
| **深色模式** | 全局 Tailwind `dark:` 适配，侧边栏底部一键切换 |

---

## 系统架构

```
┌─────────────────────────────────────────────────────────────┐
│  Vercel (前端托管)                                           │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  React 18 + TypeScript + Vite                        │  │
│  │  Tailwind CSS + Zustand + Dexie.js (IndexedDB)       │  │
│  │  KaTeX (公式) · Mermaid (脑图) · BlockNote (文档)    │  │
│  └────────────────────┬──────────────────────────────────┘  │
│                       │ fetch()                             │
│                       ▼                                     │
└───────────────────────────────────────────────────────────┘
                        │
                        │ HTTP API (JWT 鉴权)
                        ▼
┌─────────────────────────────────────────────────────────────┐
│  云服务器 (4核4G Linux)                                      │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  Node.js + Express                                    │  │
│  │  SQLite (better-sqlite3)                              │  │
│  │  Auth (bcrypt + JWT)                                  │  │
│  │  Payment (激活码系统)                                  │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## 技术栈

| 层级 | 技术 | 用途 |
|------|------|------|
| 前端框架 | React 18 + TypeScript + Vite | SPA 构建 |
| 样式 | Tailwind CSS | 原子化 CSS + 暗色模式 |
| 状态管理 | Zustand + persist | 分模块 Store，持久化到 localStorage |
| 本地数据库 | Dexie.js (IndexedDB) | 题目进度、错题记录、AI 缓存等离线存储 |
| 图标 | Lucide React | 统一图标库 |
| 路由 | React Router v7 | 页面路由 |
| 富文本 | BlockNote | 文档编辑器 |
| 图表 | Recharts | 统计数据可视化 |
| 公式渲染 | KaTeX (react-katex) | 数学公式 LaTeX 渲染 |
| 脑图 | Mermaid | 知识图谱、流程图渲染 |
| PDF | pdfjs-dist | PDF 文件解析与阅读 |
| 拖拽 | @dnd-kit | 任务看板 / 资料排序 |
| 日期 | date-fns | 日期处理（中文 locale） |
| 提示 | react-hot-toast | 全局消息提示 |
| AI 集成 | Claude / OpenAI / 自定义网关 | 智能解析、错题基因分析、AI 答疑 |
| 后端 | Node.js + Express | REST API |
| 后端数据库 | SQLite (better-sqlite3) | 用户数据存储 |
| 鉴权 | bcryptjs + jsonwebtoken (JWT) | 登录验证 |
| 进程守护 | PM2 | 后端常驻运行 |
| 前端托管 | Vercel | 静态页面部署 |

---

## 项目结构

```
DayTrack/
├── server/                          # 后端服务
│   ├── server.js                    # Express API 入口
│   ├── package.json                 # 后端依赖
│   └── data/                        # SQLite 数据库文件 (git 忽略)
│
├── src/
│   ├── components/                  # 可复用 UI 组件
│   │   ├── Sidebar.tsx              # Notion 风格侧边导航（⌘K 搜索 + 最近文档）
│   │   ├── PageCover.tsx            # 页面封面组件（渐变遮罩 + emoji）
│   │   ├── PracticeCard.tsx         # 刷题卡片（支持 ContentBlock 图/表/公式/代码渲染）
│   │   ├── WeaknessPlanCard.tsx     # 补弱计划卡片（掌握度进度条）
│   │   ├── ErrorGeneBadge.tsx       # 错误基因标签徽章
│   │   ├── BlockEditor.tsx          # BlockNote 富文本编辑器封装
│   │   ├── PdfViewerPanel.tsx       # PDF 阅读面板
│   │   ├── MermaidBlock.tsx         # Mermaid 脑图渲染
│   │   ├── AiSummaryPanel.tsx       # AI 摘要面板
│   │   ├── NoteOrganizer.tsx        # 笔记组织器
│   │   ├── TaskBoard.tsx            # 任务看板
│   │   ├── TaskKanban.tsx           # 拖拽式看板列
│   │   ├── TaskList.tsx             # 任务列表
│   │   ├── TaskItem.tsx             # 任务行项
│   │   ├── TaskFormModal.tsx        # 任务编辑弹窗
│   │   ├── TaskFilter.tsx           # 任务筛选栏
│   │   ├── MaterialCard.tsx         # 资料卡片
│   │   ├── MaterialFilter.tsx       # 资料筛选栏
│   │   └── MaterialFormModal.tsx    # 资料编辑弹窗
│   │
│   ├── pages/                       # 路由页面
│   │   ├── PracticePage.tsx         # 刷题中心（仪表盘风格首页 + 答题 + 完成页 + 模拟考计时）
│   │   ├── WrongNoteSummaryPage.tsx # 错题基因分析（AI 诊断 + 基因标签）
│   │   ├── WeaknessPage.tsx         # 补弱计划（漏洞修复闭环）
│   │   ├── TasksPage.tsx            # 任务管理
│   │   ├── MaterialsPage.tsx        # 学习资料库
│   │   ├── MaterialDetailPage.tsx   # 资料详情（PDF / 文章）
│   │   ├── StatsPage.tsx            # 学习统计
│   │   ├── JournalPage.tsx          # 学习日志
│   │   ├── DocPage.tsx              # BlockNote 文档编辑
│   │   ├── SettingsPage.tsx         # 设置 + AI 配置 + 账户管理
│   │   └── LoginPage.tsx            # 登录注册页
│   │
│   ├── store/                       # Zustand 状态管理（10 个独立模块）
│   │   ├── usePracticeStore.ts      # 刷题状态（4 种模式 + 计时 + 自动交卷）
│   │   ├── useStudyProgressStore.ts # 三轮复习进度（章节完成/轮次切换/模拟考记录）
│   │   ├── useWeaknessStore.ts      # 补弱闭环（检测→学习→练习→复习→掌握）
│   │   ├── useWrongNoteStore.ts     # 错题本状态
│   │   ├── usePageStore.ts          # 页面/文档元数据
│   │   ├── useTaskStore.ts          # 任务 CRUD + 看板
│   │   ├── useMaterialStore.ts      # 学习资料
│   │   ├── useAuthStore.ts          # 用户认证 + 付费状态
│   │   ├── useSettingsStore.ts      # AI 配置（Provider/Key/Model/CORS）
│   │   └── useThemeStore.ts         # 深色模式切换
│   │
│   ├── services/                    # 外部服务
│   │   ├── api.ts                   # REST API 客户端（JWT 自动注入）
│   │   ├── ai.ts                    # AI 调用（Claude/OpenAI/自定义网关）
│   │   ├── aiExplanationService.ts  # AI 即时解析（生成 + IndexedDB 缓存）
│   │   ├── errorGeneService.ts      # 错误基因分析服务
│   │   └── contentExtractor.ts      # 网页正文提取
│   │
│   ├── data/questions/              # 题库
│   │   ├── 2025王道数据结构(OCR)11_exam.json   # ~614 题
│   │   ├── 2025王道计算机组成原理(OCR)_exam.json
│   │   ├── 2025王道操作系统(OCR)_exam.json
│   │   ├── 2025王道计算机网络_exam.json
│   │   ├── subjectsConfig.ts        # 科目注册（id + 名称 + 动态 import）
│   │   └── index.ts                 # 题目加载 + 章节查询 + 按科目筛选
│   │
│   ├── types/index.ts               # 全局 TypeScript 类型统一定义
│   ├── lib/db.ts                    # Dexie 数据库定义 + 版本迁移
│   ├── utils/                       # 通用工具
│   │   ├── cn.ts                    # className 合并（clsx + tailwind-merge）
│   │   ├── timeUtils.ts             # 时间处理
│   │   └── dbErrorToast.ts          # 数据库错误提示
│   ├── App.tsx                      # 根组件：路由 + 全局布局
│   └── main.tsx                     # 入口文件
│
├── docs/
│   └── 题库导入格式规范.md           # 外部提取程序 JSON 格式规范
│
├── scripts/                         # 数据工具
│   ├── md_to_question.mjs           # Markdown → JSON 转换（零依赖）
│   ├── clean_chapters.py            # 题库垃圾章节清理
│   └── sample_questions.md          # 示例 Markdown 题库
│
├── public/covers/                   # AI 生成的页面封面图（7 张）
├── vite.config.ts                   # Vite 配置（PWA + 路径别名）
├── tailwind.config.js               # Tailwind CSS 配置
└── package.json                     # 前端依赖
```

---

## 核心功能

### 1. 智能刷题系统（4 种模式）

| 模式 | 入口 | 题目来源 | 特性 |
|------|------|---------|------|
| **章节练习** | 科目 → 章节 | 教材章节题库 | 逐章推进，标记完成 |
| **错题重做** | 专项突破卡片 | 历史错题（去重） | 反复巩固薄弱点 |
| **二轮弱项** | 专项突破卡片 | 补弱计划关联题目 | 针对性突破 |
| **模拟考试** | 专项突破卡片 | 全科随机打乱 | 180 分钟倒计时，自动交卷，成绩入趋势图 |

### 2. 三轮复习闭环

```
一轮 → 二轮 → 模拟考 → 成绩趋势
  │       │        │
  ▼       ▼        ▼
章节进度  弱项突破  柱状图表
```

- 章节完成自动标记进度条
- 一轮 100% 后可一键进入二轮
- 模拟考成绩自动打点趋势图（最近 12 次）

### 3. 错题基因分析

不满足于「答案错了」，而是诊断 **为什么错**：

| 基因类别 | 示例成因 |
|---------|---------|
| 概念遗忘 | 定义/定理/公式没记住 |
| 概念误解 | 理解有偏差 |
| 应用困难 | 知道概念但不会用 |
| 知识混淆 | 与其他知识点搞混 |
| 审题不清 | 漏读关键信息 |
| 粗心大意 | 计算错误/笔误 |
| 计算失误 | 过程正确但算错 |
| 方法不当 | 解题方向不对 |
| 时间压力 | 时间不够 |
| 逻辑跳跃 | 推理链不完整 |

### 4. 补弱闭环追踪

每个知识点+错误基因 = 独立修复计划，五阶段流转：

```
检测 → 学习 → 练习 → 复习 → 掌握
```

- 掌握度进度条（0-100%）
- 连续正确/错误次数追踪 → 动态难度调整
- 间隔复习时间提醒

### 5. AI 即时解析

答错时自动调用 AI 生成个性化解析：
- 按题目 `id + 用户答案` 缓存到 IndexedDB，复用不重复调用
- 加载态骨架屏，生成后即时替换
- 支持 Claude / OpenAI / 自定义网关（兼容 DeepSeek、通义千问等）

### 6. 知识库 & 文档

- BlockNote 富文本编辑器（类似 Notion）
- PDF 文件在线解析与阅读
- Mermaid 脑图渲染
- 双层级文档树 + ⌘K 全局搜索

### 7. ContentBlock 富文本题目

题库支持超越纯文本的内容块模型：

```typescript
ContentBlock =
  | { type: 'text',  text: string }                           // 普通段落
  | { type: 'image', src: string, alt?: string }              // 图片
  | { type: 'table', headers: string[], rows: string[][] }    // 表格
  | { type: 'code',  language: string, code: string }         // 代码块
  | { type: 'math',  latex: string }                          // KaTeX 数学公式
```

降级兼容：有 `contentBlocks` 用富文本渲染，无则退回 `question` 纯文本。详见 [docs/题库导入格式规范.md](docs/题库导入格式规范.md)。

### 8. Markdown 一键导入

```bash
node scripts/md_to_question.mjs input.md output.json
```

Markdown 编写题目（支持图/表/公式/代码），脚本自动转换为前端识别的 JSON 格式。

### 9. 任务 & 资料管理

- 看板视图（Todo / In Progress / Done）+ 拖拽排序（@dnd-kit）
- 资料库支持 Article / PDF 两种类型
- 难度标签 + 学习状态追踪

---

## 账户系统

- 云注册/登录（JWT 鉴权）
- 错题数据云端同步
- 激活码付费解锁

---

## 环境变量

```env
# 后端 API 地址
VITE_API_URL=http://localhost:3001
```

---

## 开发命令

```bash
npm run dev              # Vite 开发服务器
npm run build            # TypeScript 编译 + Vite 生产构建
npm run preview          # 预览生产构建产物
npm run lint             # ESLint 检查
npm run test             # Vitest 单次运行
npm run test:watch       # Vitest watch 模式
npm run test:coverage    # 测试覆盖率报告

# Electron 桌面端
npm run electron:dev     # 开发模式运行 Electron
npm run electron:build   # 完整构建 + 打包安装包

# 后端
cd server && npm install
node --watch server.js   # 开发模式 (Node 20+)
pm2 start server.js      # 生产模式
```

---

## 部署

### 前端 → Vercel

```bash
npm run build
npx vercel --prod
```

### 后端 → 云服务器

```bash
ssh root@服务器IP
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

scp -r server/ root@服务器:/app/daytrack-server/
cd /app/daytrack-server && npm install

npm install -g pm2
pm2 start server.js --name daytrack-api
pm2 save && pm2 startup
```
