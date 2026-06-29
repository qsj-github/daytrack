import chromadb
from chromadb.config import Settings
from config import CHROMA_PERSIST_DIR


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
            metadatas = [doc.get("metadata", {}) for doc in documents]
            collection.add(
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

    def list_collections(self) -> list[str]:
        # 新版 chromadb list_collections 返回 list[str]（旧版返回 Collection 对象）
        return list(self.client.list_collections())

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
