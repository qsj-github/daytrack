# 07 · 运行与部署

## 1. 本地开发

### 前置要求
- Node.js（含 npm）、Python 3.10+。

### 前端（Vite，端口 5173）
```bash
npm install
npm run dev
```

### 主后端（端口 3001）
```bash
cd backend_main
python -m venv .venv            # 首次
.venv/Scripts/pip install -r requirements.txt
# 配置 .env（参考 .env.example，至少需要 SECRET_KEY/ADMIN_PASSWORD）
.venv/Scripts/uvicorn main:app --reload --port 3001
```
> Windows 下 venv 可执行文件在 `.venv/Scripts/`，Linux/Mac 为 `.venv/bin/`。

### RAG 后端（端口 8000，仅内网）
```bash
cd backend_rag
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt
# 配置 .env（至少 ZHIPU_API_KEY、RAG_API_KEY）
.venv/Scripts/uvicorn main:app --reload --port 8000
```

### 完整启动（可并行，三端）
1. RAG 后端 :8000
2. 主后端 :3001（启动时校验 `ADMIN_PASSWORD` 强度）
3. 前端 :5173 → 浏览器打开

> `DayTrack.bat` 提供本地静态预览辅助脚本。

## 2. 环境变量速查

### 前端 `.env`
| 变量 | 说明 |
| --- | --- |
| `VITE_API_URL` | 后端地址；dev 默认 `http://localhost:3001`；**生产必须 HTTPS** |

### 主后端 `.env`（backend_main）
| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `ENV` | 否 | `development`/`production` |
| `SECRET_KEY` | 生产是 | JWT 密钥（`openssl rand -hex 32`） |
| `ADMIN_PASSWORD` | 生产是 | 初始 admin 密码 ≥8 位 |
| `CORS_ORIGINS` | 生产是 | 前端域名白名单（逗号分隔） |
| `RAG_BACKEND_URL` / `RAG_API_KEY` | 是 | 代理目标 + 共享密钥 |
| `LLM_API_KEY`/`BASE_URL`/`MODEL` | 评分用 | 智谱 GLM |
| `FREE/PAID_*`、`SCORING_*` | 否 | 配额默认值 |

### RAG 后端 `.env`（backend_rag）
`ZHIPU_API_KEY`、`RAG_API_KEY`、`CHROMA_PERSIST_DIR`、`SERVER_PORT=8000`、`EMBEDDING_MODEL`、`ENABLE_QUERY_REWRITING`、`ENABLE_RERANKING`、`JINA_API_KEY`。

## 3. 常用脚本命令

```bash
# 前端构建 / 预览 / 静态服务
npm run build                 # tsc && vite build → dist/
npx serve -s dist -l 3000
npm run preview

# 前端门禁（lint/typecheck/test 在 CI 中强制）
npm run lint                  # ESLint ts,tsx，max-warnings 0
npm run test                  # Vitest
npm run test:e2e              # Playwright 端到端

# 数据管道
npx tsx src/data/questions/ExamMineruImporter.ts [year]    # MinerU JSON → DayTrack
npx tsx src/data/questions/extractAnswersFromMd.ts [year]  # 答案充实
cd data_pipeline/rag_embed && python main.py               # 上传 RAG
```

## 4. 生产部署

### 拓扑
```
CDN (BytePlus Edge Pages / Tencent) ──> 静态 dist/
Nginx (deploy/nginx/daytrack.conf)   ──> 反向代理 API → uvicorn:3001
systemd daytrack-main.service / daytrack-rag.service
cron 每日 03:00 SQLite 备份 (deploy/backup.sh)
logrotate (deploy/logrotate.d/daytrack)
```

### 步骤
1. 构建前端并注入生产 `.env.production`（`VITE_API_URL` 必须 HTTPS）。
2. 配置后端 `ENV=production`、`SECRET_KEY`、`ADMIN_PASSWORD`、`CORS_ORIGINS`。
3. 启动 RAG 后端，务必先**上传 ChromaDB 数据**（数据管道）。
4. Nginx 转发 + systemd 进程托管 + cron 备份 + logrotate。

### Nginx / systemd 要点
- `deploy/nginx/daytrack.conf`：HTTP→HTTPS 301、HSTS、TLS 1.2/1.3 only、强加密套件、安全头。
- `deploy/systemd/daytrack-main.service`、`daytrack-rag.service`：开机自启 + 崩溃重启。
- `deploy/daytrack.cron` + `backup.sh`：每日 SQLite 备份（含 `PRAGMA integrity_check` 完整性校验）。
- 内存约束：4G 服务器用 SQLite/嵌入式 ChromaDB，不用 Redis/server 模式。

## 5. CI（GitHub Actions `.github/workflows/ci.yml`）

push master / 所有 PR 触发：
- **前端四道门禁**：lint / tsc / test / build。
- **双后端 pytest**：`backend_main` 阻塞，`backend_rag`（含 chromadb 重依赖）非阻塞，并行执行。

## 6. E2E 测试（`e2e/`）

- Playwright 策略：起 Vite dev server，后端 API 全部由 `page.route` mock（`e2e/utils.ts` `mockBackend`），不依赖真实 uvicorn。
- 种子数据经原生 IndexedDB API 写入 `DayTrackDB`，写入后 reload 触发挂载期冲刷。
- vitest 与 ESLint 已排除/放宽 `e2e/**`。
- 已含用例：`sync-flush.spec.ts`（outbox 成功/429/422 毒丸）、`wrong-note-delete-undo.spec.ts`（错题删除撤销）。