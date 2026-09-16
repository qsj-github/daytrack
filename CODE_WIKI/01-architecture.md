# 01 · 整体架构

## 1. 技术栈

| 层      | 技术                                                               | 说明                           |
| ------ | ---------------------------------------------------------------- | ---------------------------- |
| 前端     | React 18 + TypeScript + Vite + Zustand + Dexie.js + Tailwind CSS | 本地优先 SPA，IndexedDB 缓存，PWA 离线 |
| 主后端    | FastAPI + SQLAlchemy + SQLite                                    | 鉴权/同步/评分/RAG 代理，端口 3001      |
| RAG 后端 | FastAPI + ChromaDB + 智谱 GLM + Jina                               | 向量检索与 LLM，仅内网，端口 8000        |
| 部署     | Nginx + systemd + CDN(BytePlus/Tencent)                          | 反向代理 + 静态托管 + HTTPS          |

## 2. 三端拓扑

```
Browser ──HTTPS──> Nginx ──> uvicorn:3001 (backend_main)
                                │
                                └──httpx──> uvicorn:8000 (backend_rag, 内部专用)
                                                      │
                                                      ├── ChromaDB (PersistentClient, 嵌入式)
                                                      ├── OpenAI 兼容 LLM (默认豆包，智谱 GLM 可选) + 本地 embedding (bge-small-zh-v1.5)
                                                      └── Jina Reranker (top20 → top5)
```

**关键约束**：前端**永不直接**访问 `backend_rag`。所有 RAG 请求经 `backend_main/routers/rag_proxy.py` 代理，保证 `RAG_API_KEY` 只存在服务端。

## 3. 核心设计理念

### 3.1 本地优先（Offline-first）

- 全部业务数据存于浏览器 IndexedDB（Dexie），离线可完整使用刷题/错题本/任务等核心功能。

- 练习记录通过「同步 outbox」模式上行到后端。

- RAG 检索结果缓存 5 分钟 TTL；AI 解析缓存主库 7 天 TTL。

### 3.2 数据流

```
Zustand (State) → Dexie.js (IndexedDB) → React (UI)
```

- 前端状态由 Zustand 管理，持久化走 `persist` + IndexedDB。

- 所有后端请求统一经 `src/services/api.ts`（HttpOnly Cookie 会话 + 自动 refresh）。

## 4. 前端数据流与目录职责

```
src/
 ├── main.tsx / App.tsx       # 入口、路由、ErrorBoundary
 ├── store/                   # Zustand stores（认证/练习/错题/任务/打卡…）
 ├── services/                # 领域服务（SM-2、错因诊断、模考、RAG、同步…）
 │   ├── rag/                 # RAG 服务层 + 缓存 + 流式
 │   └── sync/                # 练习记录上行同步
 ├── lib/db.ts                # Dexie 数据库（24 个 schema 版本，25 张表）
 ├── data/questions/          # 题目数据 JSON + Substructure 导入工具
 ├── data/knowledge/          # 知识树/知识点
 ├── data/textbook/           # 教材章节树 + PDF 页码映射
 ├── components/              # 通用组件（PracticeCard、Sidebar、图表…）
 ├── pages/                   # 页面级组件
 ├── hooks/                   # useRAG / useNetworkStatus / useWrongNoteView 等
 ├── utils/                   # mathHtml 渲染、uuid、cn、格式工具
 └── types/index.ts           # 全局类型定义
```

## 5. 核心领域模块一览

| 模块              | Store                   | 关键服务                    | 职责                           |
| --------------- | ----------------------- | ----------------------- | ---------------------------- |
| Practice        | `usePracticeStore`      | `sm2Service`            | 刷题 + SM-2 间隔重复               |
| Wrong Notes     | `useWrongNoteStore`     | `errorGeneService`      | 错题基因诊断（AI 根因分析）              |
| Knowledge Graph | `useStudyProgressStore` | `knowledgeGraphService` | 章节掌握度，@antv/g6 可视化           |
| Mock Exam       | —                       | `mockExamService`       | 智能组卷 + 408 真题整卷仿真（2009-2025） |
| AI Scoring      | `useScoringStore`       | `api.scoreEssay`        | 简答/翻译/写作 AI 评分               |
| RAG QA          | —                       | `ragService`            | 知识问答（SSE 流式）                 |
| RAG Explain     | —                       | `ragService`            | 题目辅导（RAG 上下文）                |
| Tasks           | `useTaskStore`          | —                       | 任务看板 + 标签系统                  |
| Check-in        | `useCheckinStore`       | —                       | 每日打卡                         |

## 6. 安全设计要点

- 会话凭证放 **HttpOnly Cookie**（`daytrack_at`/`daytrack_rt`），本地只存 `isAuthenticated` UI 态；启动时 `verifySession()` 向服务端确认，防「假登录」。

- CSRF 防护：跨站写请求校验 `Origin` 是否在 CORS 白名单。

- REFRESH TOKEN 在库中只存 **SHA-256 摘要**；每小时后台清理过期/吊销 token。

- 登录锁定：每用户名 5 次失败 → 锁定 10 分钟。

- `ENABLE_AI` / `ENABLE_PAYMENT` / `ENABLE_DATA_EXPORT` / `ENABLE_ACCOUNT_DELETION` 功能开关由后端下发（`/api/config`）。

- Mermaid 渲染 `securityLevel:'strict'` + DOMPurify 白名单，防 XSS。

- 前端接口层 `src/services/api.ts` 带 token 自动刷新与 401 处理。

## 7. 关键决策（ADR 摘要）

- **SQLite 而非 Redis**：4G 内存服务器约束，限流与配额用 SQLite 表完成。

- **Embedded ChromaDB** 而非 server 模式：同样出于内存约束。

- **双后端隔离**：主后端持 `RAG_API_KEY` 并代理，密钥不下发到前端。

- **前端离线登录下线**：统一走后端在线鉴权（HttpOnly Cookie JWT）。

- **后端 user\_id 统一 Integer**：为关联查询一致性做了建表迁移（见 [06-数据库](06-database.md)）。

