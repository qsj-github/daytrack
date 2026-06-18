"""Text chunker for RAG embedding pipeline."""

import re
import hashlib
import logging
from typing import Optional

logger = logging.getLogger(__name__)

MAX_CHUNK_SIZE = 1000
MIN_CHUNK_SIZE = 500
OVERLAP_SIZE = 100


class TextChunker:
    """Chunks textbook content, questions, and knowledge tags for RAG embedding."""

    def __init__(self, max_chunk_size: int = MAX_CHUNK_SIZE, min_chunk_size: int = MIN_CHUNK_SIZE, overlap_size: int = OVERLAP_SIZE):
        self.max_chunk_size = max_chunk_size
        self.min_chunk_size = min_chunk_size
        self.overlap_size = overlap_size
        self._seen_hashes: set[str] = set()

    def _compute_hash(self, text: str) -> str:
        return hashlib.md5(text.strip().encode()).hexdigest()

    def _is_duplicate(self, text: str) -> bool:
        h = self._compute_hash(text)
        if h in self._seen_hashes:
            return True
        self._seen_hashes.add(h)
        return False

    def _truncate(self, text: str) -> str:
        if len(text) > self.max_chunk_size:
            logger.debug("Truncating text from %d to %d chars", len(text), self.max_chunk_size)
            return text[:self.max_chunk_size]
        return text

    def _split_by_chapter(self, text: str) -> list[dict]:
        chapters: list[dict] = []
        pattern = re.compile(r'^(#{1,3}\s+.+)$', re.MULTILINE)
        matches = list(pattern.finditer(text))

        if not matches:
            return [{"title": "全文", "content": text, "start": 0}]

        for i, match in enumerate(matches):
            start = match.start()
            end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
            title = match.group(1).strip().lstrip('#').strip()
            content = text[start:end].strip()
            if content:
                chapters.append({"title": title, "content": content, "start": start})
        return chapters

    def _chunk_with_overlap(self, text: str, metadata: dict) -> list[dict]:
        chunks: list[dict] = []
        if len(text) <= self.max_chunk_size:
            truncated = self._truncate(text)
            if not self._is_duplicate(truncated):
                chunks.append({**metadata, "content": truncated, "char_count": len(truncated)})
            return chunks

        start = 0
        while start < len(text):
            end = min(start + self.max_chunk_size, len(text))
            chunk_text = text[start:end]

            if len(chunk_text) < self.min_chunk_size and chunks:
                last_content = chunks[-1]["content"]
                chunks[-1] = {**chunks[-1], "content": last_content + chunk_text, "char_count": len(last_content) + len(chunk_text)}
                break

            truncated = self._truncate(chunk_text)
            if not self._is_duplicate(truncated):
                chunks.append({**metadata, "content": truncated, "char_count": len(truncated)})

            start += self.max_chunk_size - self.overlap_size
        return chunks

    def chunk_textbook(self, text: str, metadata: Optional[dict] = None) -> list[dict]:
        if not text or not text.strip():
            logger.warning("Empty textbook text provided")
            return []

        metadata = metadata or {}
        base_meta = {
            "source_type": "textbook",
            "subject": metadata.get("subject", ""),
            "chapter": metadata.get("chapter", ""),
            "page": metadata.get("page", 0),
        }

        chapters = self._split_by_chapter(text)
        all_chunks: list[dict] = []

        for chapter in chapters:
            chapter_meta = {**base_meta, "chapter_title": chapter["title"]}
            chunks = self._chunk_with_overlap(chapter["content"], chapter_meta)
            all_chunks.extend(chunks)

        logger.info("Textbook chunked into %d pieces", len(all_chunks))
        return all_chunks

    def chunk_questions(self, questions: list[dict]) -> list[dict]:
        if not questions:
            logger.warning("Empty questions list provided")
            return []

        chunks: list[dict] = []
        for q in questions:
            content_parts = [q.get("question", "")]
            if q.get("options"):
                content_parts.extend(q["options"])
            if q.get("answer"):
                content_parts.append(f"答案：{q['answer']}")
            if q.get("explanation"):
                content_parts.append(f"解析：{q['explanation']}")

            content = "\n".join(content_parts)
            content = self._truncate(content)

            if self._is_duplicate(content):
                continue

            chunk = {
                "source_type": "question",
                "id": q.get("id", ""),
                "question_type": q.get("type", ""),
                "subject": q.get("subject", ""),
                "chapter": q.get("chapter", ""),
                "node_id": q.get("nodeId", ""),
                "difficulty": q.get("difficulty", ""),
                "content": content,
                "char_count": len(content),
                "has_images": bool(q.get("relatedImages")),
                "image_paths": q.get("relatedImages", []),
            }
            chunks.append(chunk)

        logger.info("Questions chunked into %d pieces", len(chunks))
        return chunks

    def chunk_knowledge_tags(self, tags: dict) -> list[dict]:
        if not tags:
            logger.warning("Empty knowledge tags provided")
            return []

        chunks: list[dict] = []
        for tag_id, tag_data in tags.items():
            content_parts = [tag_data.get("label", "")]
            if tag_data.get("keywords"):
                content_parts.append("关键词：" + "、".join(tag_data["keywords"]))

            content = "\n".join(content_parts)
            content = self._truncate(content)

            if self._is_duplicate(content):
                continue

            chunk = {
                "source_type": "knowledge_tag",
                "tag_id": tag_id,
                "section": tag_data.get("section", ""),
                "section_name": tag_data.get("sectionName", ""),
                "content": content,
                "char_count": len(content),
            }
            chunks.append(chunk)

        logger.info("Knowledge tags chunked into %d pieces", len(chunks))
        return chunks

    def reset(self):
        self._seen_hashes.clear()
