import chromadb
from chromadb.config import Settings
from config import CHROMA_PERSIST_DIR

# 跨集合检索默认覆盖的业务集合（与 _retrieve_context 的检索范围一致）
DEFAULT_SEARCH_COLLECTIONS = ["knowledge", "textbook", "questions"]


class ChromaService:
    def __init__(self):
        # 新版 chromadb 使用 PersistentClient（旧版 chroma_db_impl 已废弃）
        self.client = chromadb.PersistentClient(
            path=CHROMA_PERSIST_DIR,
            settings=Settings(anonymized_telemetry=False),
        )

    def create_collection(self, name: str):
        return self.client.get_or_create_collection(name=name)

    def add_documents(self, collection_name: str, documents: list[dict]) -> bool:
        try:
            collection = self.client.get_collection(name=collection_name)
            ids = [doc["id"] for doc in documents]
            embeddings = [doc["embedding"] for doc in documents]
            documents_text = [doc["text"] for doc in documents]
            # chromadb 0.4.x 拒绝空 metadata dict，空值兜底为 {"_": "1"} 占位
            metadatas = [doc.get("metadata") or {"_": "1"} for doc in documents]
            # upsert 而非 add：重跑数据管道上传同一文档（ID 重复）时
            # add 会抛异常导致 500，upsert 幂等覆盖旧内容
            collection.upsert(
                ids=ids,
                embeddings=embeddings,
                documents=documents_text,
                metadatas=metadatas
            )
            return True
        except Exception as e:
            raise RuntimeError(f"Failed to add documents: {e}")

    def search(
        self,
        collection_name: str,
        query: list[float],
        top_k: int = 5,
        filter: dict = None
    ) -> list[dict]:
        try:
            collection = self.client.get_collection(name=collection_name)
            kwargs = {
                "query_embeddings": [query],
                "n_results": top_k
            }
            if filter:
                kwargs["where"] = filter
            results = collection.query(**kwargs)
            documents = []
            for i in range(len(results["ids"][0])):
                documents.append({
                    "id": results["ids"][0][i],
                    "text": results["documents"][0][i],
                    "metadata": results["metadatas"][0][i] if results["metadatas"] else {},
                    "distance": results["distances"][0][i] if results["distances"] else None
                })
            return documents
        except Exception as e:
            raise RuntimeError(f"Search failed: {e}")

    def delete_collection(self, name: str) -> bool:
        try:
            self.client.delete_collection(name=name)
            return True
        except Exception as e:
            raise RuntimeError(f"Failed to delete collection: {e}")

    def search_all(
        self,
        query: list[float],
        top_k: int = 5,
        filter: dict = None,
        collection_names: list[str] = None,
    ) -> list[dict]:
        """跨多集合检索（请求未指定 collection 时使用）。

        逐个集合检索后合并，按距离升序取 top_k；
        单个集合缺失或查询失败时跳过（降级），不影响其余集合。
        """
        merged: list[dict] = []
        for name in (collection_names or DEFAULT_SEARCH_COLLECTIONS):
            try:
                merged.extend(self.search(name, query, top_k, filter))
            except Exception:
                # 集合不存在或查询失败：跳过该集合，避免整体 500
                continue
        merged.sort(
            key=lambda r: r["distance"] if r.get("distance") is not None else float("inf")
        )
        return merged[:top_k]

    def list_collections(self) -> list[str]:
        # chromadb 0.4.x list_collections 返回 Collection 对象列表（旧版返回 str），
        # 统一取 name 转字符串，保证调用方与旧版契约一致
        raw = self.client.list_collections()
        return [c.name if hasattr(c, "name") else str(c) for c in raw]

    def get_by_metadata(self, collection_name: str, where: dict) -> list[dict]:
        """按 metadata 直接过滤获取 chunks（不需要 embedding query）。

        Args:
            collection_name: collection 名
            where: metadata 过滤条件，如 {"node_id": "ds-1.1-concept"}

        Returns:
            chunks 列表，每个含 id/text/metadata
        """
        try:
            collection = self.client.get_or_create_collection(name=collection_name)
            result = collection.get(where=where)
            return [
                {
                    "id": cid,
                    "text": doc,
                    "metadata": meta,
                }
                for cid, doc, meta in zip(
                    result.get("ids", []),
                    result.get("documents", []),
                    result.get("metadatas", []),
                )
            ]
        except Exception as e:
            raise RuntimeError(f"Failed to get_by_metadata: {e}")
