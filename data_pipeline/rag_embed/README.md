# RAG Embed Data Pipeline

将 DayTrack 题库、教材、知识点数据预处理并上传至 RAG 向量数据库。

## 安装

```bash
cd data_pipeline/rag_embed
pip install -r requirements.txt
```

## 配置

复制环境变量示例文件并按需修改：

```bash
cp .env.example .env
```

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `RAG_SERVER_URL` | RAG 服务地址 | `http://localhost:8000` |
| `INPUT_DIR` | 输入数据目录 | `src/data/questions/` |
| `BATCH_SIZE` | 批量上传大小 | `100` |

## 使用

### 试运行（不上传）

```bash
python main.py --dry-run
```

### 上传全部数据

```bash
python main.py
```

### 指定参数

```bash
python main.py \
  --input-dir src/data/questions/ \
  --server-url http://localhost:8000 \
  --collection exam_questions \
  --batch-size 50
```

### 命令行参数

| 参数 | 说明 | 默认值 |
|------|------|--------|
| `--input-dir` | 输入目录 | `src/data/questions/` |
| `--server-url` | RAG 服务地址 | `http://localhost:8000` |
| `--collection` | 指定 collection（`exam_questions`/`knowledge_tags`/`textbooks`） | 全部 |
| `--batch-size` | 批量大小 | `100` |
| `--dry-run` | 试运行 | `false` |

## 数据源

| 类型 | 文件模式 | Collection |
|------|----------|------------|
| 题目 | `*_exam.json` | `exam_questions` |
| 知识点 | `*_knowledge_tags.json` | `knowledge_tags` |
| 教材 | `*/full.md` | `textbooks` |

## 测试

```bash
pytest tests/ -v
```

## 目录结构

```
rag_embed/
├── main.py              # 主入口
├── chunker.py           # 文本分块器
├── uploader.py          # 数据上传器
├── requirements.txt     # Python 依赖
├── .env.example         # 环境变量示例
├── tests/
│   ├── __init__.py
│   ├── test_chunker.py
│   └── test_uploader.py
└── README.md
```
