"""
数据加载器 — 从 DayTrack 现有的 JSON 数据导入到 ChromaDB

导入的数据源：
  ┌───────────────────────────────────────────────────┐
  │  教材知识点                                       │
  │  src/data/knowledge/textbook-os.json              │
  │  src/data/knowledge/textbook-ds.json              │
  │  src/data/knowledge/textbook-co.json              │
  │  src/data/knowledge/textbook-cn.json              │
  │                                                   │
  │  练习题库                                         │
  │  src/data/questions/textbook-os.json              │
  │  src/data/questions/textbook-ds.json              │
  │  src/data/questions/textbook-co.json              │
  │  src/data/questions/textbook-cn.json              │
  └───────────────────────────────────────────────────┘
"""

from __future__ import annotations
import json
import logging
from pathlib import Path
from typing import Optional

from config import settings
from embedder import Embedder
from vector_store import VectorStore

logger = logging.getLogger(__name__)


class DataLoader:
    """从 JSON 文件加载数据到 ChromaDB"""

    def __init__(self, embedder: Embedder, vector_store: VectorStore):
        self.embedder = embedder
        self.vector_store = vector_store
        self.src_dir = Path(settings.DAYTRACK_SRC)

    def load_all(self, reset: bool = False):
        """加载全部数据"""
        if reset:
            self.vector_store.reset()
        self.load_textbooks()
        self.load_questions()
        counts = self.vector_store.count()
        logger.info("数据导入完成: textbook=%d, questions=%d",
                     counts["textbook"], counts["questions"])

    def load_textbooks(self):
        """加载教材知识点"""
        knowledge_dir = self.src_dir / "data" / "knowledge"
        if not knowledge_dir.exists():
            logger.warning("教材数据目录不存在: %s", knowledge_dir)
            return

        json_files = sorted(knowledge_dir.glob("textbook-*.json"))
        if not json_files:
            logger.warning("未找到教材 JSON 文件: %s/*.json", knowledge_dir)
            return

        for fp in json_files:
            self._load_textbook_file(fp)

    def _load_textbook_file(self, fp: Path):
        """加载单个教材 JSON 文件"""
        try:
            with open(fp, encoding="utf-8") as f:
                textbook = json.load(f)
        except Exception as e:
            logger.error("读取教材文件失败 %s: %s", fp.name, e)
            return

        subject = textbook.get("subject", "")
        title = textbook.get("title", fp.stem)

        ids: list[str] = []
        texts: list[str] = []
        metadatas: list[dict] = []

        for chapter in textbook.get("chapters", []):
            chapter_title = chapter.get("title", "")
            for section in chapter.get("sections", []):
                section_title = section.get("title", "")
                for point in section.get("points", []):
                    point_id = point.get("id", "")
                    point_title = point.get("title", "")
                    importance = point.get("importance", "supplementary")
                    content_blocks = point.get("content", [])

                    full_text = self._render_content_blocks(content_blocks)
                    if not full_text.strip():
                        continue

                    chunk_id = f"textbook:{point_id}"
                    ids.append(chunk_id)
                    texts.append(full_text)
                    metadatas.append({
                        "title": f"{chapter_title} - {section_title} - {point_title}",
                        "chapter": chapter_title,
                        "section": section_title,
                        "subject": subject,
                        "source_type": "textbook",
                        "importance": importance,
                        "file": fp.name,
                    })

        if ids:
            self.vector_store.add_textbook_chunks(ids, texts, metadatas)
            logger.info("  ✓ %s: 已导入 %d 个知识点", fp.name, len(ids))
        else:
            logger.warning("  × %s: 未找到知识点内容", fp.name)

    @staticmethod
    def _render_content_blocks(blocks: list[dict]) -> str:
        """将 KnowledgePointBlock 数组渲染为纯文本"""
        parts: list[str] = []
        for block in blocks:
            block_type = block.get("type", "")
            content = block.get("content", "")
            level = block.get("level", 1)

            if block_type == "heading":
                prefix = "#" * min(level, 6)
                parts.append(f"{prefix} {content}")
            elif block_type == "list":
                import re
                items = re.findall(r"<li>(.*?)</li>", content)
                for item in items:
                    clean = re.sub(r"<[^>]+>", "", item)
                    parts.append(f"- {clean}")
            elif block_type == "code":
                lang = block.get("language", "")
                parts.append(f"```{lang}\n{content}\n```")
            elif block_type == "callout":
                variant = block.get("variant", "info")
                prefix = {"tip": "💡", "warning": "⚠️", "info": "📌"}.get(variant, "📌")
                parts.append(f"{prefix} {content}")
            else:
                import re
                clean = re.sub(r"<[^>]+>", "", content)
                parts.append(clean)

        return "\n\n".join(parts)

    def load_questions(self):
        """加载练习题库"""
        questions_dir = self.src_dir / "data" / "questions"
        if not questions_dir.exists():
            logger.warning("题库目录不存在: %s", questions_dir)
            return

        json_files = sorted(questions_dir.glob("textbook-*.json"))
        if not json_files:
            logger.warning("未找到题库 JSON 文件: %s/*.json", questions_dir)
            return

        for fp in json_files:
            self._load_questions_file(fp)

    def _load_questions_file(self, fp: Path):
        """加载单个题库 JSON 文件"""
        try:
            with open(fp, encoding="utf-8") as f:
                questions = json.load(f)
        except Exception as e:
            logger.error("读取题库文件失败 %s: %s", fp.name, e)
            return

        ids: list[str] = []
        texts: list[str] = []
        metadatas: list[dict] = []

        for q in questions:
            qid = q.get("id", "")
            question_text = q.get("question", "")
            options = q.get("options", [])
            answer = q.get("answer", "")
            explanation = q.get("explanation", "")
            subject = q.get("subject", "")
            chapter = q.get("chapter", "")
            difficulty = q.get("difficulty", "medium")
            source_label = q.get("sourceLabel", "")

            options_text = "\n".join(options) if options else ""

            full_text = (
                f"【题目】{question_text}\n"
                f"{options_text}\n"
                f"【答案】{answer}\n"
                f"【解析】{explanation}"
            )

            chunk_id = f"question:{qid}"
            ids.append(chunk_id)
            texts.append(full_text)
            metadatas.append({
                "title": f"{chapter} - {question_text[:50]}",
                "subject": subject,
                "chapter": chapter,
                "source_type": "question",
                "difficulty": difficulty,
                "source_label": source_label,
                "file": fp.name,
            })

        if ids:
            self.vector_store.add_questions(ids, texts, metadatas)
            logger.info("  ✓ %s: 已导入 %d 道题目", fp.name, len(ids))
