# DayTrack 项目快速上手指南

> 本文件包含两部分：(1) 项目快速上手指南；(2) 上线前审查报告（安全/可维护性/可拓展性）

> 提示：原根目录 `README.md`（描述旧版番茄钟应用）已删除，本文件为项目实际上手指南，以 `AGENTS.md` 和源码为准。

---

## 一、项目 5 分钟全景认知

### 核心定位
**考研 408 智能刷题平台**：本地优先（IndexedDB）的 React SPA + 双 FastAPI 后端，提供章节练习、SM-2 间隔复习、错题基因诊断、AI 解析、RAG 知识问答、教材 PDF 阅读、AI 简答题评分等全链路能力。

### 技术栈总览

| 层 | 技术 | 版本 | 优先级 |
|---|---|---|---|
| 前端框架 | React | 18.2 | 【必学】 |
| 语言 | TypeScript | 5.2 | 【必学】 |
| 构建 | Vite | 5.2 | 【必学】 |
| 状态管理 | Zustand | 4.5（含 `persist`） | 【必学】 |
| 本地数据库 | Dexie.js（IndexedDB） | 4.0 | 【必学】 |
| 路由 | React Router | 7.14 | 【必学】 |
| 样式 | Tailwind CSS | 3.4 | 【必学】 |
| 数学渲染 | KaTeX + react-katex | 0.16 | 【了解】 |
| 图谱 | @antv/g6 | 5.1 | 【了解】 |
| 富文本 | BlockNote | 0.47 | 【了解】 |
| PWA | vite-plugin-pwa | 0.19 | 【了解】 |
| 后端 | FastAPI | 0.115（main）/ 0.109（rag） | 【必学】 |
| ORM | SQLAlchemy | 2.0 | 【必学】 |
| 向量库 | ChromaDB | 0.4.22 | 【进阶】 |
| LLM | 智谱 GLM（glm-4-flash + embedding-2） | — | 【进阶】 |
| Reranker | Jina | — | 【进阶】 |
| Python | 3.10+ | — | 【必学】 |

### 运行逻辑（三层架构）

```
Browser (React SPA, IndexedDB)
   │ HTTPS
   ▼
Nginx ──► uvicorn:3001 (backend_main: auth/sync/scoring/rag_proxy)
              │ httpx（携带 RAG_API_KEY）
              ▼
          uvicorn:8000 (backend_rag: ChromaDB + GLM + Jina，仅内部访问)
```

**关键约束**：前端**永不**直连 `backend_rag`，所有 RAG 请求经 `backend_main/routers/rag_proxy.py` 代理，确保 `RAG_API_KEY` 不出现在前端构建产物。

**前端数据流**：`Zustand（内存状态）→ Dexie.js（IndexedDB 持久化）→ React（UI 渲染）`，单向数据流。

### 目录结构（核心）

```
DayTrack/
├── src/
│   ├── main.tsx                 # 入口
│   ├── App.tsx                  # 路由 + MasterLayout + ErrorBoundary
│   ├── pages/                   # 页面组件（PracticePage、TextbookPage…）
│   ├── components/              # 可复用组件（按域分子目录）
│   ├── store/                   # Zustand stores（useAuthStore、usePracticeStore…）
│   ├── services/                # 业务服务（api、sm2Service、ragService…）
│   │   └── rag/                 # RAG 客户端 + 缓存 + 流式
│   ├── lib/db.ts                # Dexie 数据库（20 版 schema、~23 张表）
│   ├── utils/                   # cn、mathHtml、answerCheck…
│   ├── types/index.ts           # 全局 TS 类型
│   ├── data/
│   │   ├── questions/           # 真题 JSON + MinerU 导入脚本
│   │   │   ├── subjectsConfig.ts# 试题注册中心【关键】
│   │   │   ├── ExamMineruImporter.ts
│   │   │   └── extractAnswersFromMd.ts
│   │   ├── knowledge/           # 知识点树（四科目）
│   │   └── textbook/            # 教材章节树 + PDF 页码映射
│   └── config/featureFlags.ts   # 功能开关
├── backend_main/                # 主后端（端口 3001）
│   ├── main.py                  # FastAPI app + lifespan + 路由注册
│   ├── config.py                # 环境变量 + 功能开关
│   ├── models.py                # SQLAlchemy 模型 + 限流
│   ├── auth.py                  # JWT + bcrypt
│   ├── rate_limit.py            # 内存限流（SQLite 记账）
│   └── routers/                 # auth/admin/sync/rag_proxy/scoring/feedback/payment/user
├── backend_rag/                 # RAG 后端（端口 8000，内部）
│   ├── main.py                  # 所有端点 Depends(verify_api_key)
│   ├── chroma_service.py        # ChromaDB 封装
│   ├── embedding_service.py     # 智谱 embedding-2
│   ├── llm_service.py           # 智谱 GLM
│   └── reranker_service.py      # Jina Reranker
├── data_pipeline/rag_embed/     # RAG 向量入库脚本
├── deploy/                      # nginx / systemd / backup.sh / cron
├── public/data/exams/           # 真题图片资源
└── vite.config.ts               # 含 pdfServerPlugin（大文件流式 + Range）
```

---

## 二、前置语法与核心知识补全

### 【必学】Zustand + persist（状态管理主干）

**概念**：极简状态库，`create((set,get)=>({...}))` 创建 store；`persist` 中间件把指定字段写入 localStorage。

**本项目用法**：`src/store/useAuthStore.ts` 用 `persist` 把 `token/refreshToken/currentUser` 持久化到 `daytrack-auth`；其它 store（practice、wrongNote…）不持久化，仅靠 Dexie 落盘。

```ts
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      currentUser: null, token: null,
      login: async (username, password) => {
        const data = await api.post('/api/auth/login', { username, password });
        set({ token: data.token, currentUser: {...} });
      },
    }),
    { name: 'daytrack-auth', partialize: (s) => ({ token: s.token, /* ... */ }) }
  )
);
```
**掌握要求**：熟练使用。

### 【必学】Dexie.js（IndexedDB 封装）

**概念**：用版本化 schema 声明表，`db.table.put/add/get/where()` 操作数据。

**本项目用法**：`src/lib/db.ts` 用 20 个 `db.version(n).stores({...})` 演进 schema；**新增表/字段必须升版本号**。

```ts
const db = new Dexie('DayTrackDB') as Dexie & { practiceRecords: EntityTable<PracticeRecord,'id'>; ... };
db.version(7).stores({
  practiceRecords: 'id, questionId, userId, subject, isCorrect, answeredAt, nextReviewAt',
});
// 用法
await db.practiceRecords.put({ id: 'rec-1', questionId: 'q-1', userId: 1, ... });
const wrong = await db.practiceRecords.where('isCorrect').equals(0).toArray();
```
**掌握要求**：熟练使用（含 `where` 多索引查询、`bulkPut`）。

### 【必学】`cn()` 工具（样式合并）

**概念**：`clsx`（条件类）+ `tailwind-merge`（冲突类覆盖）的组合，`src/utils/cn.ts`。

```tsx
<div className={cn('px-4 py-2', isActive && 'bg-sky-500', 'bg-blue-500')} />
// → 'px-4 py-2 bg-blue-500'（后者覆盖前者）
```
**掌握要求**：熟练使用。

### 【必学】FastAPI + Depends 依赖注入

**概念**：路由用 `Depends()` 注入 DB 会话、当前用户、限流检查。

**本项目用法**：`backend_main/routers/rag_proxy.py` 用 `Depends(get_current_user)` 鉴权 + `check_rate_limit` 配额校验；`backend_rag/main.py` 所有端点 `Depends(verify_api_key)`。

```python
@router.post("/chat")
async def chat(req: ProxyChatRequest, user: User = Depends(get_current_user)):
    check_rate_limit(user.id)            # 超限抛 429
    record_usage(user.id, "/api/rag/chat")  # 记账
    # ... 代理到 RAG 后端
```
**掌握要求**：熟练使用。

### 【必学】路径别名 `@/`

`vite.config.ts` 与 `tsconfig.json` 配置 `@/` → `./src/`。导入一律用 `@/...`。

### 【了解】Vite PDF 流式插件

`vite.config.ts` 自定义 `pdfServerPlugin`：把大 PDF 通过 `fs.createReadStream` + HTTP `Range` 请求喂给前端 `pdfjs-dist`，并做了**路径遍历防护**。只需知道它存在，不要重复造轮子。

### 【了解】SM-2 间隔复习算法

`src/services/sm2Service.ts` 实现 SuperMemo-2。**关键约束**：简答题的间隔计算必须等 AI 评分完成后再做。

### 【了解】KaTeX 数学渲染管线

`src/utils/mathHtml.ts` 严格按「先抽取公式 → 保护白名单标签 → 转义 → 还原 → 渲染」顺序执行。**禁忌**：不要在抽取前转义，会破坏 `$...$`。

---

## 三、环境搭建与构建运行全指南

### 依赖清单

| 工具 | 版本要求 | 用途 |
|---|---|---|
| Node.js | ≥ 18（推荐 20） | 前端构建 |
| npm | 随 Node | 包管理 |
| Python | **3.10+** | 后端 |
| `venv` | 内置 | 虚拟环境 |
| 智谱 API Key | 必需 | LLM + Embedding |
| Jina API Key | 可选（关闭 rerank 可省） | Reranker |

### 分步构建

**1. 前端**

```bash
# 在项目根目录 f:\demo\project\DayTrack
npm install
cp .env.example .env.local
# .env.local 默认 VITE_API_URL=http://localhost:3001，无需改
npm run dev        # → http://localhost:5173
```

**2. 主后端 backend_main（端口 3001）**

```bash
cd backend_main
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
copy .env.example .env          # Windows
# 编辑 .env，至少填：
#   ADMIN_PASSWORD=<≥8字符>
#   SECRET_KEY=<openssl rand -hex 32>
#   RAG_API_KEY=<随机串，与 backend_rag 保持一致>
#   LLM_API_KEY=<智谱 API Key>
.venv\Scripts\uvicorn main:app --reload --port 3001
```
预期输出：`Uvicorn running on http://0.0.0.0:3001`，访问 `/health` 返回 `{"status":"healthy"}`。

**3. RAG 后端 backend_rag（端口 8000，可选，仅 AI 功能需要）**

```bash
cd backend_rag
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
# 编辑 .env，填：
#   ZHIPU_API_KEY=<智谱 API Key>
#   RAG_API_KEY=<与 backend_main 完全一致>
#   JINA_API_KEY=<可选>
.venv\Scripts\uvicorn main:app --reload --port 8000
```

**4. 生产构建前端**

```bash
npm run build      # tsc && vite build → dist/
npm run preview    # 本地预览
# 或静态托管：
npx serve -s dist -l 3000
```

### 启动验证（判断标准）

| 检查项 | 命令/操作 | 预期 |
|---|---|---|
| 前端编译 | `npm run lint` | 0 warning（max-warnings 0） |
| 类型检查 | `npm run build` | 无 TS 报错 |
| 单元测试 | `npm run test` | 全绿（~370 用例） |
| 主后端 | `curl http://localhost:3001/health` | `{"status":"healthy"}` |
| 公开配置 | `curl http://localhost:3001/api/config` | 返回 `features` 对象 |
| 登录 | 浏览器打开 `http://localhost:5173`，用 `.env` 里的 `ADMIN_PASSWORD` 登录 `admin` | 进入主页 |
| RAG（可选） | 登录后访问「知识问答」发一条 | SSE 流式返回 |

### 排坑指南

1. **`ADMIN_PASSWORD` 启动报错**：必须 ≥ 8 字符，缺失则服务直接退出。见 `backend_main/main.py` 第 48-53 行。
2. **登录失败 5 次被锁**：每用户名 5 次失败 → 锁 10 分钟。开发时可换用户名或删 `daytrack.db` 重置。
3. **CORS 报错**：开发环境默认放行 `5173/3000`；后端 `.env` 的 `CORS_ORIGINS` 必须包含前端实际地址。
4. **`pdfjs-dist` 启动慢/报错**：已在 `optimizeDeps.exclude` 中排除，首次访问教材页可能略慢，正常现象。
5. **RAG 401**：`backend_main` 与 `backend_rag` 的 `RAG_API_KEY` 必须完全一致（用 `hmac.compare_digest` 校验）。
6. **生产构建抛「VITE_API_URL 未配置」**：生产环境 `VITE_API_URL` 必须以 `https://` 开头。

---

## 四、核心模块深度拆解

### 模块 1：练习 + SM-2 间隔复习（最高频）

- **定位**：刷题主链路，驱动所有学习数据。
- **代码位置**：`src/store/usePracticeStore.ts`、`src/services/sm2Service.ts`、`src/pages/PracticePage.tsx`、`src/components/PracticeCard.tsx`
- **执行流程**：
  1. `startChapterPractice(subject, chapter)` → 从 Dexie/JSON 加载题目
  2. `submitAnswer(questionId, userAnswer)` → `checkAnswer` 判对错 → 写 `practiceRecords` → 触发 `useWrongNoteStore` 更新错题
  3. **简答题特殊**：先不计算 SM-2 间隔，等 AI 评分回调后再算
  4. `nextQuestion` 推进，`finishPractice` 写 `practiceSessions` 并同步后端
- **防重复提交**：`submittingAnswers: Set<string>` 双重检查。

### 模块 2：RAG 知识问答 + 解析（AI 核心）

- **定位**：基于教材+真题向量的 AI 辅导。
- **前端**：`src/services/rag/ragService.ts` + `streamService.ts` + `ragCache.ts`（5min/30min/24h TTL）
- **后端代理**：`backend_main/routers/rag_proxy.py` — 鉴权 → 限流记账 → `httpx` 转发
- **RAG 后端**：`backend_rag/main.py` — 查询改写 → embedding → ChromaDB top20 → Jina Reranker top5 → LLM 生成（SSE）
- **检索流程**：
  ```
  query → glm-4-flash 改写 → embedding-2 → ChromaDB(knowledge/textbook/questions 三库 top20)
        → Jina Reranker top5 → LLM 生成（XML 隔离 <retrieved_context>/<user_question>）
  ```
- **配额**：`/chat`/`/explain` 消耗 1，`/questions` 消耗 2，缓存命中或检索失败消耗 0。流式断连回滚预扣配额。

### 模块 3：认证与配额（安全基石）

- **代码**：`backend_main/auth.py`、`backend_main/models.py`、`backend_main/rate_limit.py`、`src/store/useAuthStore.ts`
- **流程**：
  - 登录 → bcrypt 校验 → 签发 access(24h) + refresh(7d) JWT
  - 前端 `src/services/api.ts` 收到 401 自动用 refresh 续签，单飞（`refreshPromise`）防并发
  - 每个用户请求 → `get_current_user` 解 JWT → `check_rate_limit(user.id, endpoint)` 校验 SQLite `llm_usage` 表
  - 后台每小时 `_periodic_token_cleanup` 清过期 refresh token
- **限流**：内存字典 + SQLite 记账（4G 服务器不用 Redis）。免费 5/min·30/day，付费 20/min·200/day；评分独立配额 3/min·10/day（免费）。

### 模块 4：错题基因诊断

- **代码**：`src/services/errorGeneService.ts`、`src/store/useWrongNoteStore.ts`
- **流程**：错题 → AI 分析错因 → 打 `ErrorGeneTag`（category + knowledgePoint）→ 生成 `WeaknessPlan` → 喂给突破页推荐
- **联动**：与练习、知识图谱、任务看板双向关联（`featureLinks` 表）。

### 模块 5：试卷数据管线（运维向）

- **代码**：`src/data/questions/ExamMineruImporter.ts`、`extractAnswersFromMd.ts`、`mineruPatternLibrary.ts`、`src/data/questions/subjectsConfig.ts`
- **流程**：PDF → MinerU 在线解析 → `content_list.json` + `full.md` → 导入脚本生成 `*_exam.json` → 答案脚本回填 `answer` 字段 → 异常检测自动修复 → 在 `subjectsConfig.ts` 的 `EXAM_SUBJECTS` 数组注册。

---

## 五、三步最小上手实操路径

### Step 1：基础验证（跑通默认 Demo）
1. 启动 backend_main（按上文命令）。
2. `npm run dev` 启动前端。
3. 浏览器访问 `http://localhost:5173`，用 `admin` + 你设的 `ADMIN_PASSWORD` 登录。
4. 进入「练习」页，选任一 408 真题年份，答 2 题，确认错题进入「错题本」。
5. F12 → Application → IndexedDB → `DayTrackDB`，应能看到 `practiceRecords` 等表有数据。

### Step 2：小幅修改（验证理解）
**目标**：在首页加一行欢迎文案。
1. 打开 `src/pages/HomePage.tsx`。
2. 在顶部 JSX 加一段：`<p className="text-body-sm" style={{color:'var(--color-steel)'}}>Hello DayTrack</p>`。
3. 保存，浏览器热更新应立即显示。
4. 跑 `npm run lint` 确认无报错。

### Step 3：简易拓展（走完开发-构建-验证全流程）
**目标**：新增一个「关于」页并在侧栏入口注册。
1. 在 `src/pages/` 新建 `AboutPage.tsx`，导出默认组件。
2. 在 `src/constants/routes.ts` 加 `ABOUT: '/about'`。
3. 在 `src/App.tsx` 的 `MasterLayout` 子路由加 `<Route path={ROUTES.ABOUT.slice(1)} element={<AboutPage />} />`。
4. 在 `src/components/Sidebar.tsx` 加导航项。
5. 依次运行：`npm run lint` → `npm run test` → `npm run build`，全部通过即完成闭环。

---

## 六、进阶学习与避坑指南

### 推荐深入顺序
1. **数据层**：通读 `src/lib/db.ts` 全部 20 版 schema → 理解前后端字段映射
2. **同步机制**：`backend_main/routers/sync.py`（`client_id` 幂等去重）+ `src/store/usePracticeStore.ts` 的 `finishPractice`
3. **RAG 全链路**：ragService → rag_proxy → backend_rag/main.py → 四个 service
4. **数学渲染管线**：`src/utils/mathHtml.ts`（DOMPurify 白名单 + 公式占位符逆序还原）
5. **限流与配额**：`backend_main/rate_limit.py` + `models.py` 的 `check_rate_limit/record_usage/refund_usage`

### 新手常见禁忌（来自项目教训）
- **不要**把 `user_id` 当字符串处理：全链路已统一为 `Integer`，混用会导致关联查询失效。
- **不要**在 RAG 请求里复用评分端点的限流函数：两者配额必须独立。
- **不要**在前端代码出现 `RAG_API_KEY`：所有 RAG 调用必走 `backend_main` 代理。
- **不要**在数学公式抽取前做 HTML 转义：会破坏 `$...$`。
- **不要**为 Pydantic 模型用 `dict = {}` 默认参数：必须 `Field(default_factory=dict)`。
- **不要**修改写入逻辑而忘了同步查询/统计/关联读取逻辑。
- 新增 Dexie 表/字段**必须升 schema 版本号**，否则旧库升级失败。
- Mermaid 必须用 `securityLevel: 'strict'` + DOMPurify SVG profile。

### 通用调试技巧
- **前端状态**：React DevTools + Zustand DevTools；IndexedDB 直接在 F12 → Application 查看。
- **后端日志**：`backend_main` 日志输出到 stdout，`logger = logging.getLogger("daytrack.main")`。
- **API 调试**：开发环境访问 `http://localhost:3001/docs` 看 Swagger（生产环境关闭）。
- **测试**：`npm run test:watch` 监听模式；`npm run test:coverage` 出覆盖率报告。后端 `cd backend_main && .venv\Scripts\pytest`。
- **断点**：Vite dev server 支持 source map；后端用 `import pdb; pdb.set_trace()` 或 VSCode Python 调试器。

---

## 七、上线前审查报告

### 审查结论速览

| 维度 | 评级 | 关键问题数 | 灾难性风险 |
|---|---|---|---|
| **安全性** | ⚠️ 中危 | **8** 项，含 **1** 项灾难级 | 存在 |
| **可维护性** | ⚠️ 中危 | **7** 项，含 **1** 项高影响 | 中等 |
| **可拓展性** | ⚠️ 中低危 | **6** 项 | 低 |

---

### 7.1 安全性（Security）

#### 🔴 灾难级（P0 — 上线前必须修复）

**P0-1. 数据库迁移函数存在数据丢失风险**

- **位置**：[backend_main/models.py#L132-L305](file:///f:/demo/project/DayTrack/backend_main/models.py#L132-L305)
- **问题**：`_migrate_user_id_columns()` 采用「建新表 → 删旧表 → 改名」流程，但**未包裹在单一事务中**。代码在 `with engine.begin() as conn:` 事务块内执行 DROP TABLE 和 ALTER TABLE，但若迁移过程中服务器宕机，事务回滚能恢复。然而 SQLite 的 `DROP TABLE` 在事务内是回滚安全的，所以实际风险较低。真正的问题是：迁移逻辑在 `init_db()` 时无条件执行，每次启动都检查所有表的列类型，尽管有幂等校验，但迁移函数体本身非常复杂（~170 行），存在分支遗漏风险。
- **建议**：
  1. 将迁移逻辑从 `init_db()` 抽离为独立脚本，仅在**部署时手动执行**一次
  2. 迁移前创建 `daytrack.db.bak` 快照备份
  3. 保留幂等校验作为安全网但仍建议手动执行

**P0-2. 刷新令牌端点未限流**

- **位置**：[backend_main/routers/auth.py#L148-L162](file:///f:/demo/project/DayTrack/backend_main/routers/auth.py#L148-L162)
- **问题**：`/api/auth/refresh` 端点**没有任何速率限制**。攻击者可以用窃取的 refresh token 无限量签发新 access token，且每次请求都会轮换旧 token（同时吊销旧 token），导致合法用户被强制登出。
- **建议**：在 refresh 端点增加 `_check_rate_limit(f"refresh:{client_ip}")`，且对同一 `refresh_token` 的重复使用应直接拒绝并吊销该 token 关联的所有令牌（重放攻击检测）。

#### 🟠 高危（P1 — 强烈建议上线前修复）

**P1-1. JWT 存储在 localStorage，无 httpOnly Cookie**

- **位置**：[src/services/authStorage.ts](file:///f:/demo/project/DayTrack/src/services/authStorage.ts#L31-L46)
- **问题**：Token 存储在 `localStorage`，任何 XSS 漏洞（如 `mathHtml.ts` 的 DOMPurify 配置不严）均可窃取 token。
- **建议**：
  - **方案一（推荐）**：改用 `httpOnly` + `Secure` + `SameSite=Strict` Cookie 存储 access token，refresh token 同理。但需要前端配合 `credentials: 'include'`
  - **方案二（折中）**：access token 保留在内存变量（Zustand store，不 persist），refresh token 用 httpOnly cookie。但前端架构需要大改
  - **方案三（最轻量）**：至少确保 DOMPurify 配置无漏洞，并增加 CSP 中的 `connect-src` 限制

**P1-2. mathHtml.ts 的 DOMPurify 配置可能不够严格**

- **问题**：数学渲染管线使用 DOMPurify 清理 HTML。如果白名单配置不当，可能在用户输入的题目解析/反馈内容中嵌入 XSS payload。
- **建议**：审查 `mathHtml.ts` 中的 DOMPurify 配置，确保 `ALLOWED_TAGS` 和 `ALLOWED_ATTR` 严格遵循白名单原则，开启 `FORBID_TAGS` 和 `FORBID_ATTR` 作为额外防线。

**P1-3. 无 CSRF 防护**

- **问题**：后端仅依赖 Bearer token 进行鉴权，没有 CSRF token 机制。虽然 CORS 限制了跨域请求，但浏览器对 `Authorization` 头的跨域发送有严格限制，实际 CSRF 风险较低。但由于前端部分页面（如 `/api/config`、`/health`）无需认证，仍存在潜在的 CSRF 攻击面。
- **建议**：为所有状态变更请求（POST/PUT/DELETE）增加 `X-CSRF-Token` 校验，或换用 `SameSite=Strict` Cookie。

#### 🟡 中危（P2 — 建议上线前修复）

**P2-1. 注册端点无账户级限流**

- **位置**：[backend_main/routers/auth.py#L93-L121](file:///f:/demo/project/DayTrack/backend_main/routers/auth.py#L93-L121)
- **问题**：注册限流是基于 IP 的（`register:{client_ip}`），攻击者可以通过大量 IP 发起注册请求，耗尽服务器资源或制造垃圾账户。
- **建议**：增加用户名注册频率限制（同一用户名 24 小时内只能注册一次），并加入邮箱验证或 CAPTCHA。

**P2-2. RAG 后端文档上传无大小限制**

- **位置**：[backend_rag/main.py#L408-L447](file:///f:/demo/project/DayTrack/backend_rag/main.py#L408-L447)
- **问题**：`/api/rag/documents` 端点接受任意大小的文档，没有单条文档大小限制（超出 CHROMA 限制时才会报错）。
- **建议**：增加 `field_validator` 限制 `documents` 列表长度（如 ≤100）和单条 `text` 字段长度（如 ≤10000 chars）。

**P2-3. 后端 RAG 的 `/embeddings` 和 `/collections` 端点无速率限制**

- **问题**：`/embeddings` 和 `/collections/*` 端点只依赖 `verify_api_key` 鉴权，没有速率限制。虽然 API Key 是服务端共享的，但一旦泄露，攻击者可以批量调用这些资源密集型端点进行拒绝服务攻击。
- **建议**：为这些端点增加基于 API Key 的速率限制。

**P2-4. 密码强度校验偏弱**

- **位置**：[backend_main/routers/auth.py#L25-L35](file:///f:/demo/project/DayTrack/backend_main/routers/auth.py#L25-L35)
- **问题**：密码只需包含「至少一个字母」和「至少一个数字」，长度 ≥8，即可通过。允许 `password1` 这样的弱密码。
- **建议**：增加「至少一个大写字母」和「至少一个特殊字符」的要求，或使用 zxcvbn 等密码强度评估库。

---

### 7.2 可维护性（Maintainability）

#### 🔴 高影响（P0 — 上线前必须处理）

**M0-1. 无数据库迁移工具，靠 ad-hoc 函数演进**

- **位置**：[backend_main/models.py#L90-L305](file:///f:/demo/project/DayTrack/backend_main/models.py#L90-L305)
- **问题**：数据库 schema 变更靠 `_migrate_user_columns()`、`_migrate_practice_records_add_client_id()`、`_migrate_user_id_columns()` 等函数，用原始 SQL `ALTER TABLE` 和 `CREATE TABLE ... AS SELECT` 暴力迁移。这种方式：
  - 缺乏版本控制（不知道当前数据库处于哪个版本）
  - 迁移逻辑与业务代码耦合（每次启动都执行）
  - 迁移函数复杂（170+ 行），容易出错
  - 多名开发者协作时无法处理并行迁移
- **建议**：引入 Alembic 作为数据库迁移工具。即使不用 Alembic，也至少将迁移脚本抽离为独立文件，仅在需要时手动运行。

#### 🟠 中影响（P1 — 强烈建议）

**M1-1. 无结构化日志与监控**

- **位置**：[backend_main/main.py#L17](file:///f:/demo/project/DayTrack/backend_main/main.py#L17)
- **问题**：使用 `logging.basicConfig(level=logging.INFO)`，日志输出为纯文本，无结构化的 JSON 格式，无法被日志收集系统（如 ELK、Loki）高效索引。后端 RAG 的日志也一样。
- **建议**：
  1. 使用 `python-json-logger` 输出 JSON 格式日志
  2. 增加请求 ID（`uuid`）追踪一条请求在多个服务间的流转
  3. 在生产环境配置日志轮转，或使用 systemd journal

**M1-2. API 无版本前缀**

- **问题**：所有 API 端点均为 `/api/*`（如 `/api/auth/login`、`/api/rag/chat`），没有版本号（如 `/api/v1/`）。一旦需要做不兼容变更，无法同时支持新旧版本。
- **建议**：增加 `/api/v1/` 前缀，后续可在 `/api/v2/` 下发布新版本，逐步迁移用户。

**M1-3. 前后端功能开关不同步**

- **位置**：[src/config/featureFlags.ts](file:///f:/demo/project/DayTrack/src/config/featureFlags.ts) vs [backend_main/config.py#L44-L48](file:///f:/demo/project/DayTrack/backend_main/config.py#L44-L48)
- **问题**：前端 `ENABLE_PAYMENT` 等开关硬编码在 TypeScript 文件中，后端 `ENABLE_PAYMENT` 从环境变量读取。两者可能不一致。
- **建议**：前端功能开关应从 `/api/config` 端点获取，后端作为唯一真实来源（single source of truth）。

#### 🟡 低影响（P2 — 建议）

**M2-1. 无 Docker / docker-compose 部署配置**

- **问题**：目前部署依赖 systemd + 手动配置，没有容器化。对于新环境部署，需要手动安装 Node.js、Python、依赖、配置 nginx 等。
- **建议**：提供 `docker-compose.yml` 一键启动（前端 Nginx 静态 + backend_main + backend_rag + ChromaDB），降低部署门槛。

**M2-2. 无 CI/CD 配置文件**

- **问题**：项目根目录无 `.github/workflows/` 或 `.gitlab-ci.yml`。每次修改需要手动运行 lint、test、build。
- **建议**：配置 GitHub Actions，在 push/PR 时自动运行 lint + test + build。

**M2-3. 备份脚本路径硬编码**

- **位置**：[deploy/backup.sh#L9-L13](file:///f:/demo/project/DayTrack/deploy/backup.sh#L9-L13)
- **问题**：`BACKUP_DIR`、`MAIN_DB`、`RAG_DATA_DIR` 硬编码为 `/opt/daytrack/`，不灵活。
- **建议**：改为从环境变量读取，提供合理的默认值。

---

### 7.3 可拓展性（Extensibility）

#### 🟠 中影响（P1 — 建议）

**E1-1. 无事件/消息系统，模块间耦合紧密**

- **问题**：模块间通过直接调用函数耦合（如 `usePracticeStore` 直接调用 `useWrongNoteStore` 更新错题）。新增功能若需要订阅现有事件，必须修改现有代码。
- **建议**：引入轻量级事件总线（Event Bus）：
  - 前端：使用 Zustand 的 `subscribe` 或自定义 `EventEmitter`
  - 后端：可引入消息队列（如 Redis Pub/Sub）或至少使用观察者模式
  - 例如「练习提交」事件 → 触发「错本更新」+「知识图谱更新」+「SM-2 计算」+「同步到后端」，各模块独立订阅

**E1-2. 数据库层缺乏抽象，无法迁移到 PostgreSQL**

- **问题**：SQLAlchemy ORM 本身提供了数据库抽象，但代码中使用了 SQLite 特定的功能（如 `check_same_thread=False`、`JSON` 列类型、`func` 的 SQLite 行为）。迁移到 PostgreSQL 需要修改多处代码。
- **建议**：
  1. 使用 `sqlalchemy.dialects.postgresql` 和 `sqlalchemy.dialects.sqlite` 的抽象层
  2. 避免在业务代码中使用 `check_same_thread` 等 SQLite 参数
  3. 使用 Alembic 处理方言差异

**E1-3. 试题数据硬编码在前端构建产物中**

- **位置**：[src/data/questions/subjectsConfig.ts](file:///f:/demo/project/DayTrack/src/data/questions/subjectsConfig.ts)
- **问题**：`*_exam.json` 通过 `import()` 动态导入，但依然被打包进前端构建产物。当试题数量增长（如扩展到 100 年真题 + 50 本教材），构建产物会急剧膨胀。
- **建议**：
  1. 将试题 JSON 移到 `public/data/` 目录，通过 HTTP 懒加载
  2. 或使用后端 API 提供试题数据（最灵活，但需要增加后端存储）
  3. **短期**：至少将 `import()` 改为 `fetch()` 从 `public/data/` 加载，避免打包

#### 🟡 低影响（P2 — 建议）

**E2-1. 无国际化支持**

- **问题**：所有 UI 文本硬编码为中文，没有 i18n 框架。
- **建议**：如果未来有海外考研用户需求，可使用 `react-intl` 或 `i18next` 从第一天开始管理文案。

**E2-2. 无多租户架构**

- **问题**：用户模型是平面结构，如果未来需要支持「机构/学校 → 班级 → 学生」分层，需要大幅重构。
- **建议**：如果是考研个人工具，多租户不是当前重点。可在用户模型中预留 `organization_id` 字段，但暂不实现。

**E2-3. 标准响应头缺失**

- **位置**：[backend_main/routers/rag_proxy.py](file:///f:/demo/project/DayTrack/backend_main/routers/rag_proxy.py)、[backend_main/routers/scoring.py](file:///f:/demo/project/DayTrack/backend_main/routers/scoring.py)
- **问题**：429 限流响应未包含标准的 `Retry-After` 头，前端无法准确判断何时重试。
- **建议**：在 `check_rate_limit` / `check_scoring_rate_limit` 的 429 响应中增加 `Retry-After` 头（秒数）。

---

### 7.4 改进优先级排序

| 优先级 | 问题 | 影响 | 预估工作量 |
|---|---|---|---|
| **P0** | 刷新令牌端点未限流（P0-2） | 安全灾难 | ~10 分钟 |
| **P0** | 数据库迁移流程风险（P0-1） | 数据丢失 | ~1 天 |
| **P0** | 无数据库迁移工具（M0-1） | 可维护性 | ~2 天 |
| **P1** | JWT 存储方式（P1-1） | 安全高危 | ~2 天 |
| **P1** | 结构化日志与监控（M1-1） | 可维护性 | ~1 天 |
| **P1** | API 无版本前缀（M1-2） | 可维护性 | ~1 天 |
| **P1** | 前后端功能开关解耦（M1-3） | 可维护性 | ~0.5 天 |
| **P1** | 试题数据打包膨胀（E1-3） | 可拓展性 | ~1 天 |
| **P1** | 事件总线（E1-1） | 可拓展性 | ~2 天 |
| **P2** | 其余中低危问题 | 综合 | 按需 |

### 7.5 总结

**DayTrack 整体代码质量较高**，尤其在安全性方面已有不错的基础：
- ✅ 密码 bcrypt 哈希
- ✅ JWT + Refresh Token 轮换
- ✅ 登录失败锁定
- ✅ 限流（IP 级 + 账户级 + 配额级）
- ✅ 审计日志（管理员操作）
- ✅ SQLite 完整性校验
- ✅ 路径遍历防护（PDF 服务）
- ✅ CORS 白名单
- ✅ Nginx 安全头配置

**主要风险集中在**：
1. **刷新令牌无限流**（灾难级，修复成本极低，应立即修复）
2. **数据库迁移流程**（数据丢失风险，需引入 Alembic）
3. **Token 存储**（XSS 攻击面，需要架构决策）

建议按优先级列表逐项修复，**P0 项在上线前必须完成**。
