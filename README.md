# DayTrack · 行迹录

> 一款集成刷题、错题本、知识库与 AI 解析的学习平台

---

## 系统架构

```
┌─────────────────────────────────────────────────────────────┐
│  Vercel (前端托管)                                           │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  React 18 + TypeScript + Vite                        │  │
│  │  Tailwind CSS + Zustand + Dexie.js (IndexedDB)       │  │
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

## 技术栈

| 层级 | 技术 | 用途 |
|------|------|------|
| 前端 | React 18 + TypeScript + Vite | UI 框架 |
| 状态管理 | Zustand + persist | 全局状态 + 持久化 |
| 本地数据库 | Dexie.js (IndexedDB) | 离线缓存 |
| 样式 | Tailwind CSS | UI 样式 |
| 图标 | Lucide React | 图标库 |
| 路由 | React Router v7 | 页面路由 |
| AI 集成 | Claude / OpenAI / 自定义 API | 智能解析、出题、总结 |
| 后端 | Node.js + Express | REST API |
| 后端数据库 | SQLite (better-sqlite3) | 用户数据存储 |
| 鉴权 | bcryptjs + jsonwebtoken (JWT) | 登录验证 |
| 进程守护 | PM2 | 后端常驻运行 |
| 前端托管 | Vercel | 静态页面部署 |

## 项目结构

```
DayTrack/
├── server/                      # 后端服务
│   ├── server.js                # Express API 入口
│   ├── package.json             # 后端依赖
│   └── data/                    # SQLite 数据库文件 (git 忽略)
│
├── src/
│   ├── components/              # 可复用 UI 组件
│   │   ├── BottomSheet.tsx      # 底部弹出面板
│   │   ├── Sidebar.tsx          # 侧边导航栏
│   │   ├── PracticeCard.tsx     # 刷题卡片组件
│   │   ├── PracticeResultPanel.tsx  # 刷题结果面板
│   │   ├── WrongNoteDetail.tsx  # 错题详情内容
│   │   ├── WrongNoteAnalyzer.tsx# 错题深度分析
│   │   ├── AiSolverPanel.tsx    # AI 解题解析
│   │   ├── SmartTutorPanel.tsx  # AI 智能答疑
│   │   ├── AiSummaryPanel.tsx   # AI 摘要面板
│   │   ├── TagBadge.tsx         # 标签徽章
│   │   └── knowledge/           # 知识库组件
│   │       ├── SubjectTabs.tsx
│   │       ├── KnowledgeSidebar.tsx
│   │       ├── KnowledgeContent.tsx
│   │       ├── ContentRenderer.tsx
│   │       └── PracticeLinkCard.tsx
│   │
│   ├── pages/                   # 页面组件
│   │   ├── PracticePage.tsx     # 刷题中心
│   │   ├── WrongNotesPage.tsx   # 错题本
│   │   ├── WrongNoteSummaryPage.tsx  # 错题总结
│   │   ├── KnowledgePage.tsx    # 知识库
│   │   ├── StatsPage.tsx        # 学习统计
│   │   ├── SettingsPage.tsx     # 设置 + 账户管理
│   │   └── ...                  # 其他页面
│   │
│   ├── store/                   # Zustand 状态管理
│   │   ├── useAuthStore.ts      # 用户认证 + 付费状态
│   │   ├── usePracticeStore.ts  # 刷题状态 + 云端同步
│   │   ├── useWrongNoteStore.ts # 错题本状态
│   │   ├── useKnowledgeStore.ts # 知识库状态
│   │   └── ...
│   │
│   ├── services/                # 外部服务
│   │   ├── api.ts               # API 客户端 (JWT 自动注入)
│   │   ├── ai.ts                # AI 调用 (Claude/OpenAI/自定义)
│   │   └── ...
│   │
│   ├── data/                    # 静态数据
│   │   ├── questions/           # 题库 JSON
│   │   ├── knowledge/           # 教材 JSON
│   │   └── categories.ts        # 考试分类配置
│   │
│   ├── types/                   # TypeScript 类型
│   ├── lib/                     # 工具库 (Dexie DB 定义)
│   ├── App.tsx                  # 根组件
│   └── main.tsx                 # 入口文件
│
├── docs/                        # 文档
├── vite.config.ts               # Vite 配置
├── tailwind.config.js           # Tailwind 配置
└── package.json                 # 前端依赖
```

## 核心功能

### 刷题系统
- 章节练习（按科目录入的题目逐章刷）
- 历年真题（408 统考模拟）
- 题目自动批改 + 答案选项逐行对比

### 错题本
- 答错自动收录，云端同步
- 底部弹出面板查看详情（选项对比 + 解析）
- 按照科目筛选 + 待复习标记

### 知识库
- 考试分类体系（考研 / 考公 / 可扩展）
- 教材内容阅读，知识点分章节展示
- 关联刷题入口

### AI 辅助
- 错题深度分析
- 智能解题解析
- 资料总结生成

### 账户系统
- 云注册/登录（JWT 鉴权）
- 错题数据云端同步
- 激活码付费解锁（免费版有限额）

## 环境变量

```env
# 后端 API 地址（本地开发 / 线上服务器）
VITE_API_URL=http://localhost:3001
```

## 开发命令

```bash
npm run dev           # 前端开发服务器
npm run build         # 前端生产构建
npx tsc --noEmit      # TypeScript 类型检查

# 后端
cd server
npm install
node --watch server.js  # 开发模式 (Node 20+)
pm2 start server.js     # 生产模式
```

## 部署

### 前端 → Vercel

```bash
npm run build
npm install -g vercel
vercel --prod
```

### 后端 → 云服务器

```bash
ssh root@你的服务器IP
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

scp -r server/ root@你的服务器:/app/daytrack-server/

cd /app/daytrack-server
npm install
npm install -g pm2
pm2 start server.js --name daytrack-api
pm2 save
pm2 startup
```
