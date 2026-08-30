# ChromaDB 升级评估（0.4.22 → 1.x）

> 评估日期：2026-08-30。结论先行：**短期维持 0.4.22**，升级收益不抵迁移风险；
> 本文固化现状用面与升级步骤，未来需要升级时按清单执行。

## 一、现状用面（升级兼容性评估的输入）

全部 ChromaDB API 调用集中在 `chroma_service.py`（main.py 仅经 ChromaService 间接调用）：

| API | 位置 | 说明 |
|-----|------|------|
| `PersistentClient(path, settings)` | chroma_service.py:12-15 | 嵌入式模式，无网络面 |
| `Settings(anonymized_telemetry=False)` | chroma_service.py:14 | 0.4.x 配置项 |
| `get_or_create_collection` | chroma_service.py:18, 116 | 懒创建 |
| `get_collection` | chroma_service.py:22, 48 | |
| `collection.upsert` | chroma_service.py:30 | 不用 add，重跑幂等 |
| `collection.query(query_embeddings, n_results, where)` | chroma_service.py:49-55 | 自管向量（智谱 embedding-2），未传 embedding_function |
| `collection.get(where=...)` | chroma_service.py:117 | |
| `delete_collection` / `list_collections` | chroma_service.py:70, 102 | list_collections 已按 0.4.x 返回 Collection 对象取 `c.name` |

- Collections：`knowledge` / `textbook` / `questions`（默认检索三集合）
- id 约定：`md5("{source_type}:{subject}:{chapter_title}:{text[:200]}")`（data_pipeline/rag_embed/chunker.py:250-257）
- metadata：仅 str/int/float/bool，空 dict 兜底 `{"_": "1"}`（chroma_service.py:26-27，0.4.x 拒绝空 metadata）
- 持久化：`CHROMA_PERSIST_DIR`（默认 `./data`），纯本地文件
- 测试：`tests/test_chroma.py` 用真实库（`./test_data`）覆盖持久化/过滤/删除；`test_chroma_service.py`/`test_upsert.py` mock `PersistentClient`

## 二、1.x 相对 0.4.22 的重大变更

1. **1.0（2025）为重写版本**：数据格式变更，官方要求使用迁移工具（`chroma migrate`）转换持久化目录，不能直接指向旧目录启动。
2. **默认 embedding 依赖变化**：0.4.x 默认会牵连 onnxruntime 等（本项目的 requirements 未引入是因为从未用默认 embedding function）；1.x 的依赖面与体积有变化，4G 服务器约束下需重新评估内存占用。
3. **认证实现移除**：0.4.16+ 官方不再内置 auth 实现（本项目为嵌入式 + 应用层 verify_api_key，不受影响）。
4. **配置项演进**：`Settings(anonymized_telemetry=...)` 等参数在 1.x 下名称/行为可能变化，需回归 `chroma_service.py:14`。

## 三、CVE 风险分析（为什么"不紧急"）

- CVE-2026-45829（2026 年披露）：ChromaDB **FastAPI server 组件**的未认证 RCE
  （用户可控的 embedding function 配置在鉴权前被处理）。
- 本项目使用 `PersistentClient` **嵌入式模式**：无 HTTP 服务、不暴露端口，
  仅由 backend_rag 进程内调用；RCE 攻击面（远程未认证请求）不存在。
- 前置条件对照：攻击者需能写入 ChromaDB 的集合配置才有意义，而本服务仅内网可达
  （8000 端口仅 127.0.0.1，见 deploy/systemd/daytrack-rag.service）。

## 四、结论与升级步骤（未来执行）

**结论**：维持 0.4.22。理由：嵌入式模式无 CVE 暴露面；用面小但数据格式迁移有实打实风险；
4G 服务器对新版本依赖体积/内存需实测。

未来需要升级时（如需要新过滤能力/长期维护线）：

1. 备份 `CHROMA_PERSIST_DIR` 整目录（`cp -r data data.bak-$(date +%F)`）
2. `pip install chromadb==<目标版本>` 更新 `requirements.txt:3`
3. 按官方迁移文档执行数据迁移工具（https://docs.trychroma.com/docs/overview/migration ）
4. 逐项核对 `chroma_service.py`：`Settings` 参数、空 metadata 兜底是否仍必需、`list_collections` 返回类型
5. 回归：`cd backend_rag && pytest tests/test_chroma.py tests/test_chroma_service.py tests/test_upsert.py -v`
6. 冒烟：上传一份教材 chunk → `/api/rag/search` 检索比对结果数量

## 参考来源

- Chroma 官方迁移文档：https://docs.trychroma.com/docs/overview/migration
- chroma-core/docs migration.md：https://github.com/chroma-core/docs/blob/main/docs/migration.md
- CVE-2026-45829 分析（Orca Security）：https://orca.security/resources/blog/chromadb-pre-auth-rce-vulnerability/
