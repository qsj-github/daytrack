#!/usr/bin/env python3
"""
知识库初始化脚本

用法：
  python init_db.py           # 增量导入（已有数据则跳过）
  python init_db.py --reset   # 清空后重新导入

流程：
  1. 加载 BGE-M3 Embedding 模型
  2. 连接/创建 ChromaDB
  3. 从 DayTrack JSON 数据导入教材知识点和题库
  4. 打印导入统计
"""

import sys
import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)


def main():
    reset = "--reset" in sys.argv

    logger.info("=" * 50)
    logger.info("DayTrack 知识库初始化")
    logger.info("=" * 50)
    if reset:
        logger.info("模式: 全量重建（清空已有数据）")
    else:
        logger.info("模式: 增量导入（跳过已存在的条目）")

    from embedder import Embedder
    from vector_store import VectorStore
    from data_loader import DataLoader

    logger.info("正在加载 Embedding 模型 (BGE-M3)...")
    embedder = Embedder()
    embedder.load()
    logger.info("✓ Embedding 模型就绪，维度: %d", embedder.dimension)

    vector_store = VectorStore(embedder)
    db_count = vector_store.count()
    logger.info("当前向量库状态: textbook=%d, questions=%d",
                db_count["textbook"], db_count["questions"])

    if db_count["textbook"] > 0 and db_count["questions"] > 0 and not reset:
        logger.info("✓ 知识库已有数据，跳过导入（如需重建请加 --reset 参数）")
        return

    loader = DataLoader(embedder, vector_store)
    loader.load_all(reset=reset)

    counts = vector_store.count()
    logger.info("")
    logger.info("=" * 50)
    logger.info("导入完成！最终统计:")
    logger.info("  教材知识点: %d 条", counts["textbook"])
    logger.info("  练习题目:   %d 道", counts["questions"])
    logger.info("  总计:       %d 条", counts["textbook"] + counts["questions"])
    logger.info("=" * 50)


if __name__ == "__main__":
    main()
