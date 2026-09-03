# 05 · 数据管道与题目处理

## 1. 概述

主体数据生产包含两条管道：
1. **真题 JSON 导入**（`src/data/questions/`）：PDF → MinerU → DayTrack 题目 JSON。
2. **RAG Embedding 上传**（`data_pipeline/rag_embed/`）：题库/教材/知识点 → ChromaDB。

---

## 2. 真题导入管道（前端题目数据）

### 流程
```
PDF → MinerU (在线工具) → content_list.json + full.md
  → ExamMineruImporter.ts (npx tsx) → *_exam.json
  → extractAnswersFromMd.ts (npx tsx) → answer 字段充实
  → mineruPatternLibrary.ts (异常检测与自动修复)
  → 人工复核
  → subjectsConfig.ts 注册
```

### 步骤与脚本（`src/data/questions/`）
| 步骤 | 脚本 | 说明 |
| --- | --- | --- |
| 1 | MinerU 在线工具 | 导出 `content_list.json` + `full.md` 到某年份目录 |
| 2 | `ExamMineruImporter.ts` | 读取 `content_list.json`，处理 text/title/list/table/image/interline_equation，产出 `*_exam.json` |
| 3 | `extractAnswersFromMd.ts` | 从 `full.md` 正则提取 A/B/C/D 答案，回写 `answer` 字段 |
| 4 | `mineruPatternLibrary.ts` | `detectAnomalies()` / `applyAutoFixes()`：缺选项、hash 图片、LaTeX 错误等 |
| 5 | 人工复核 | 检查选择/简答缺失项、过短答案 |
| 6 | `subjectsConfig.ts` | 注册到 `EXAM_SUBJECTS` |

### 配套
- `repairExamData.ts` — 数据修复工具。
- `examPaperMeta.ts` — 真题整卷元数据（分值/科目/年份映射，含 2014/2016/2019 等科目换位年份例外）。
- 校验测试：`dataQuality.test`、`questionLoader.test`、`questionValidation.test`、`mineruImport.test`、`examPaperMeta.test`。

### 常见问题修复对照
| 问题 | 修复 |
| --- | --- |
| LaTeX 显示错误 | 确保 `$...$` 包裹全部数学 |
| 表格错乱 | `<td>` 内用 `<br>` 而非 `\n` |
| 选择误判为简答 | 检查 `options` ≥2 项 |
| ID 格式不一致 | 脚本自动补位至 3 位 |

---

## 3. RAG Embedding 上传管道（`data_pipeline/rag_embed/`）

### 目录结构
| 文件 | 职责 |
| --- | --- |
| `main.py` | CLI 调度入口：读 `INPUT_DIR`，分类处理，调用 chunker + uploader |
| `chunker.py` | `TextChunker`：Markdown 分块、去重隔离（按 source_type）、清理噪音 |
| `uploader.py` | `RAGUploader`：调 `POST /api/rag/documents`，支持 batch/checkpoint/retry/进度条 |
| `analyze_chunks.py` | chunk 质量分析 |
| `tests/` | chunker、uploader 测试 |

### 关键点
- 按 `exam` / `knowledge` / `textbook` 分类处理。
- `TextChunker` 按 `source_type` 隔离 `questions/tags/textbook` 去重状态。
- 支持 `--collection`、`--dry-run`、`BATCH_SIZE`、`RAG_SERVER_URL`。
- 教材 chunk：按知识点 tag 细分 section，多 tag 按 sub_section/关键词密度分配。

### 运行
```bash
cd data_pipeline/rag_embed && python main.py
```

---

## 4. 数据源（前端静态数据 `src/data/`）

| 目录 | 内容 |
| --- | --- |
| `questions/*_exam.json` | 历年 408 真题（2009-2026）+ 英语二 + 考研数学二 + 王道 2026 模拟 |
| `questions/subjectsConfig.ts` | 科目注册表 |
| `knowledge/` | 知识树：`data-structures`、`computer-organization`、`operating-system`、`computer-network`、`keywordMap` |
| `textbook/` | 教材章节树 `chapterTree.ts` + PDF 页码映射（`*_pdf_page_map.json`） |
| `knowledgeBase.ts` | 知识点库索引 |

### 题目图片
- 存放：`public/data/exams/{examId}/imgs/img_q{n}_{idx}.jpg`
- 题目文本内嵌 `<img>` + `relatedImages` 数组双重渲染路径（详见项目惯例）。