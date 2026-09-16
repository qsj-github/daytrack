# 08 · 依赖清单

## 1. 前端（`package.json`）

### 运行时依赖
| 依赖 | 用途 |
| --- | --- |
| `react` / `react-dom` ^18.2 | UI 框架 |
| `react-router-dom` ^7 | 路由 |
| `zustand` ^4.5 | 状态管理 |
| `dexie` ^4 / `dexie-react-hooks` | IndexedDB 访问 |
| `@antv/g6` ^5 | 知识图谱可视化 |
| `@blocknote/core|mantine|react` ^0.47 | 富文本块编辑器 |
| `@dnd-kit/core|sortable|utilities` | 拖拽（任务看板） |
| `katex` / `react-katex` | 数学 LaTeX 渲染 |
| `mermaid` ^11 | 图/流程图渲染 |
| `isomorphic-dompurify` | HTML/SVG 安全净化（XSS 防护） |
| `pdfjs-dist` ^4 | PDF 渲染（教材阅读） |
| `recharts` ^2 | 图表 |
| `framer-motion` ^12 | 动画 |
| `lucide-react` | 图标 |
| `date-fns` ^3 | 日期处理 |
| `react-hot-toast` | 通知 |
| `clsx` / `tailwind-merge` | 类名组合（`cn()`） |

### 开发依赖
| 依赖 | 用途 |
| --- | --- |
| `vite` ^5 | 构建 |
| `typescript` ^5 | 类型 |
| `tailwindcss` ^3 / `postcss` / `autoprefixer` | 样式 |
| `eslint` ^8 / `@typescript-eslint/*` | 质量门禁（max-warnings 0） |
| `vitest` ^3 / `@vitest/coverage-v8` | 单元测试 |
| `jsdom` / `fake-indexeddb` | 测试运行环境 |
| `@testing-library/react|jest-dom|user-event` | 组件测试 |
| `@playwright/test` ^1 | E2E 测试 |
| `vite-plugin-pwa` | PWA 离线支持 |

## 2. 主后端（`backend_main/requirements.txt`）

| 依赖 | 版本 | 用途 |
| --- | --- | --- |
| `fastapi` | 0.115.0 | Web 框架 |
| `uvicorn` | 0.30.0 | ASGI 服务器 |
| `sqlalchemy` | 2.0.30 | ORM |
| `PyJWT` | 2.8.0 | JWT 签发/解析（python-jose 3.3.0 停维护，已替换） |
| `bcrypt` | 4.0.1 | 密码哈希（passlib 1.7.4 停维护，改为 bcrypt 直连） |
| `python-multipart` | 0.0.9 | 表单处理 |
| `httpx` | 0.27.2 | 代理调 RAG 后端 |
| `python-dotenv` | 1.0.1 | 环境变量加载 |

## 3. RAG 后端（`backend_rag/requirements.txt`）

| 依赖 | 版本 | 用途 |
| --- | --- | --- |
| `fastapi` | 0.109.0 | Web 框架 |
| `uvicorn` | 0.27.0 | ASGI 服务器 |
| `chromadb` | 0.4.22 | 向量数据库（嵌入式 PersistentClient） |
| `fastembed` | 0.7.0 | 本地 embedding（bge-small-zh-v1.5，默认后端；zhipuai 死依赖已移除，LLM 走 OpenAI 兼容客户端） |
| `python-dotenv` | 1.0.1 | 环境变量加载 |
| `pydantic` | 2.5.3 | 输入校验 |
| `httpx` | 0.27.0 | 调 Jina Reranker |

## 4. 数据管道（`data_pipeline/rag_embed/requirements.txt`）
分块、上传、重试相关 Python 依赖（本质是 `main.py`/`chunker.py`/`uploader.py` 对 RAG 后端的 `POST /api/rag/documents` 封装）。

## 5. 我 → 依赖关系图

```
React SPA ──HTTPS──> backend_main(3001) ──httpx──> backend_rag(8000)
                        │                            ├─ OpenAI 兼容客户端 → LLM（默认豆包，智谱可选）
                        │                            ├─ chromadb → 本地向量
                        └─ sqlalchemy → SQLite       └─ httpx → Jina Reranker

data_pipeline ──HTTP──> backend_rag /api/rag/documents

前端离线数据：Dexie/IndexedDB（DayTrackDB）
部署：Nginx → uvicorn；systemd；cron 备份；logrotate
```

## 6. 关键运行版本约束

- **Build target**：ES2022。
- **Mermaid**：≥ 11.15.0（安全修复）。
- **Tailwind**：使用 `--color-*` CSS 变量明暗主题。
- **ID 生成**：统一 `safeId()`（`crypto.randomUUID()` 会因非安全上下文抛错）。
- `pdfjs-dist` 从 Vite optimizeDeps 排除。