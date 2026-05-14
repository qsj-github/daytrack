# AI Tutor Service — 智能答疑后端

基于 Python + LangChain 理念（手工打造）的轻量 RAG 答疑服务。

## 架构

```
┌─────────────┐    POST /api/ask     ┌──────────────────────────────┐
│  DayTrack    │ ──────────────────►  │  FastAPI (localhost:8765)     │
│  (前端)      │                     │                                │
│             │ ◄──────────────────  │  ┌──────────────────────────┐ │
│  SmartPanel │   { answer, sources }│  │  BGE-M3 (本地 Embedding) │ │
└─────────────┘                     │  └──────────┬───────────────┘ │
                                    │             │                  │
                                    │  ┌──────────▼───────────────┐ │
                                    │  │  ChromaDB (本地向量存储)  │ │
                                    │  └──────────┬───────────────┘ │
                                    │             │                  │
                                    │  ┌──────────▼───────────────┐ │
                                    │  │  DeepSeek/通义千问 API    │ │
                                    │  │  (仅 LLM 走网络)          │ │
                                    │  └──────────────────────────┘ │
                                    └──────────────────────────────┘
```

- **Embedding**: BGE-M3 本地运行，不联网
- **向量库**: ChromaDB 持久化到磁盘，不联网
- **LLM**: DeepSeek / 通义千问 API（需要网络）
- **数据**: 自动从 DayTrack 的 JSON 教材/题库导入

## 快速开始

```bash
# 1. 安装依赖
pip install -r requirements.txt

# 2. 配置环境变量（复制后修改）
copy .env.example .env
# 编辑 .env，填入 DeepSeek API Key

# 3. 初始化知识库（从 DayTrack 现有数据导入）
python init_db.py

# 4. 启动服务
python main.py
# 服务运行在 http://localhost:8765

# 5. 打开 DayTrack 前端，使用"AI 智能答疑"功能
```

## API 接口

### POST /api/ask

通用 RAG 增强问答。

```json
{
  "question": "什么是进程调度？",
  "subject": "operating-system",
  "history": []
}
```

### POST /api/ask-with-question

针对特定题目的智能答疑（带题目上下文）。

```json
{
  "question": "这道题的 FCFS 算法怎么算？",
  "subject": "operating-system",
  "currentQuestion": {
    "id": "textbook-os-001",
    "question": "...",
    "options": ["A. ...", "B. ..."],
    "answer": "A",
    "explanation": "..."
  },
  "history": []
}
```

### GET /api/health

健康检查。

### POST /api/reindex

手动触发全量知识库重建索引。
