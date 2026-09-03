# DayTrack Code Wiki

> 考研 408 智能刷题平台的完整代码知识库。本文档从架构、模块职责、关键类与函数、依赖关系与运行方式五个维度系统化梳理代码库。

## 文档目录

| 文档 | 内容 |
| --- | --- |
| [01-架构总览](01-architecture.md) | 整体架构、三端拓扑、数据流、技术栈 |
| [02-前端](02-frontend.md) | React 前端：路由、状态管理、数据层、服务层 |
| [03-后端-main](03-backend-main.md) | `backend_main`：鉴权、同步、RAG 代理、评分、限流 |
| [04-后端-rag](04-backend-rag.md) | `backend_rag`：Embedding、ChromaDB、LLM、重排序 |
| [05-数据管道](05-data-pipeline.md) | MinerU 真题导入、RAG Embedding 上传 |
| [06-数据库](06-database.md) | IndexedDB(Dexie) + SQLite 数据层设计 |
| [07-运行与部署](07-run-and-deploy.md) | 环境变量、本地运行、生产部署、CI |
| [08-依赖清单](08-dependencies.md) | 前端/后端/工具链依赖与职责 |

## 项目一句话概况

**DayTrack** 是一个面向「计算机 408 统考」的智能刷题平台，采用 **前端本地优先 SPA + 双 FastAPI 后端 + RAG 大模型** 的三层架构。天然支持离线练习（IndexedDB），考试类 AI 解析/评分/检索能力由主后端代理到内网 RAG 后端完成。

## 快速入口

```bash
# ── 前端（Vite，端口 5173）──
npm install && npm run dev

# ── 主后端（FastAPI + SQLite，端口 3001）──
cd backend_main && .venv/bin/uvicorn main:app --reload --port 3001

# ── RAG 后端（FastAPI + ChromaDB + 智谱 GLM，端口 8000，仅内网）──
cd backend_rag && .venv/bin/uvicorn main:app --reload --port 8000
```

> 更完整的启动与部署说明见 [07-运行与部署](07-run-and-deploy.md)。

## 目录速查

| 目录 | 说明 |
| --- | --- |
| `src/` | React 前端（组件/页面/状态/服务/题目数据） |
| `backend_main/` | 主后端（鉴权、同步、RAG 代理、评分、限流、SQLite） |
| `backend_rag/` | RAG 后端（Embedding、ChromaDB、LLM、重排序，仅内网） |
| `data_pipeline/rag_embed/` | 教材/题库 → ChromaDB 的上传管道 |
| `public/data/exams/` | 历年 408 真题 JSON、题目图片 |
| `deploy/` | Nginx、systemd、备份、日志轮转等生产配置 |
| `e2e/` | Playwright 端到端测试 |
| `pdfjs-viewer/` | PDF.js 阅读器（嵌入前端 iframe） |

## 核心领域模块

Practice（刷题）、Wrong Notes（错题基因诊断）、Knowledge Graph（知识图谱）、Mock Exam（智能组卷/真题模考）、AI Scoring（AI 评分）、RAG QA / RAG Explain（AI 问答与解析）、Tasks（任务看板）、Check-in（打卡）。