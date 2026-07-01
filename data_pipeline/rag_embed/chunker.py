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
        # 按 source_type 隔离去重，避免 questions / tags / textbook 之间互相影响
        self._seen_hashes: dict[str, set[str]] = {}

    # ── 标题编号正则（类属性）──
    _RE_SECTION = re.compile(r"^##\s+(\d+\.\d+(?:\.\d+)?)\s+(.+)$", re.MULTILINE)
    _RE_CHAPTER = re.compile(r"^##\s+第\d+章")
    _RE_SKIP = re.compile(
        r"^##\s+(?:"
        r"【|考纲|知识框架|复习提示|本节"
        r"|一、.*题|二、.*题|三、.*题"  # 选择题/应用题等
        r"|答案与解析|答案|解析"
        r"|解答|命题追踪"
        r"|归纳总结|思维拓展|注意"
        r"|\d{2}\.\s"  # 答案编号如 "01. D"
        r")"
    )
    # 行内噪音：扫一扫二维码广告、王道水印、命题追踪考点提示行
    _RE_INLINE_NOISE = re.compile(
        r"^(?:扫一扫|视频讲解|王道计算机教育|命题追踪.*$)"
    )
    # 无效图片引用：images/ 相对路径（MinerU 解析时图片未下载到本地）
    _RE_DEAD_IMAGE = re.compile(r'!\[[^\]]*\]\(images/[^)]+\)')
    # 连续空行（3+ → 2）
    _RE_BLANK_LINES = re.compile(r'\n{3,}')

    def _parse_sections(self, text: str) -> list[dict]:
        """解析 Markdown 标题层级，提取 section 编号及其对应内容。

        返回列表中每个元素:
          {"section": "1.1", "title": "1.1 数据结构的基本概念", "content": "...", "level": 2}
        无编号标题（如 "第1章"、"1. 数据"）不产生独立条目，其内容归入最近的 section。
        试题/答案等非教材正文内容会被跳过。
        """
        lines = text.split("\n")
        sections: list[dict] = []
        current_section: dict | None = None
        content_lines: list[str] = []
        skipping = False  # 是否正在跳过试题/答案内容

        for line in lines:
            m = self._RE_SECTION.match(line)
            if m:
                # 遇到新的有效 section，停止跳过
                skipping = False
                # 保存上一个 section
                if current_section is not None:
                    current_section["content"] = self._clean_content("\n".join(content_lines))
                    sections.append(current_section)
                section_num = m.group(1)
                title = f"{section_num} {m.group(2).strip()}"
                level = section_num.count(".") + 1
                current_section = {
                    "section": section_num,
                    "title": title,
                    "content": "",
                    "level": level,
                }
                content_lines = []
                continue

            # 检查是否是应跳过的标题
            if self._RE_CHAPTER.match(line) or self._RE_SKIP.match(line):
                skipping = True
                continue

            # 如果正在跳过试题/答案内容，跳过非 section 行
            if skipping:
                continue

            # 过滤行内噪音（扫一扫广告、王道水印、命题追踪考点提示）
            if self._RE_INLINE_NOISE.match(line):
                continue

            # 其他 ## 标题（无编号）归入当前 section
            if line.startswith("## ") and not m:
                content_lines.append(line)
                continue

            if current_section is not None:
                content_lines.append(line)

        # 保存最后一个 section
        if current_section is not None:
            current_section["content"] = self._clean_content("\n".join(content_lines))
            sections.append(current_section)

        return sections

    def _clean_content(self, text: str) -> str:
        """最终内容清理：移除无效图片引用、压缩连续空行。

        教材 full.md 中的 images/xxx.jpg 是 MinerU 解析时的相对路径，
        但图片文件未下载到本地，前端渲染会出现破损图标，RAG 检索也会引入噪音。
        """
        if not text:
            return ""
        # 移除无效图片引用
        text = self._RE_DEAD_IMAGE.sub('', text)
        # 压缩连续空行（3+ → 2）
        text = self._RE_BLANK_LINES.sub('\n\n', text)
        return text.strip()

    def _split_section_by_tags(
        self, content: str, tags: list[dict], section: str
    ) -> list[dict]:
        """将一个 section 的内容按知识点 tag 细分。

        策略：
        1. 如果只有一个 tag，整个 section 内容归入该 tag
        2. 多 tag 时，优先按 sub_section 标题（如 ## 2.2.1）切分
        3. 无 sub_section 标题时，按关键词密度分配段落
        """
        if not content or not content.strip():
            return []

        if len(tags) == 1:
            return [{"tag_id": tags[0]["id"], "content": content}]

        # 策略 1：按 sub_section 标题切分
        sub_sections = self._parse_sections(content)

        # 尝试将 sub_section 分配给 tag（按关键词匹配）
        assigned: dict[str, list[str]] = {t["id"]: [] for t in tags}
        unassigned_subs: list[dict] = []

        for sub in sub_sections:
            best_tag = self._best_tag_for_content(sub["content"], tags)
            if best_tag:
                assigned[best_tag["id"]].append(sub["content"])
            else:
                unassigned_subs.append(sub)

        # 策略 2：对未分配的 sub_section 按段落关键词密度分配
        if unassigned_subs:
            for sub in unassigned_subs:
                best_tag = self._best_tag_for_content(sub["content"], tags)
                if best_tag:
                    assigned[best_tag["id"]].append(sub["content"])

        # 如果没有任何 sub_section 标题，按段落关键词密度分配
        if not sub_sections:
            paragraphs = [p.strip() for p in content.split("\n\n") if p.strip()]
            # 若按双换行仅得到一个段落且存在多个 tag，按句号进一步切分
            if len(paragraphs) == 1 and len(tags) > 1:
                sentences = [s for s in re.split(r"(?<=。)", paragraphs[0]) if s.strip()]
                if len(sentences) > 1:
                    paragraphs = sentences
            for para in paragraphs:
                best_tag = self._best_tag_for_content(para, tags)
                if best_tag:
                    assigned[best_tag["id"]].append(para)
                else:
                    # 兜底：归入第一个 tag
                    assigned[tags[0]["id"]].append(para)

        result = []
        for tag in tags:
            parts = assigned.get(tag["id"], [])
            if parts:
                result.append({"tag_id": tag["id"], "content": "\n\n".join(parts)})
        return result

    def _best_tag_for_content(
        self, content: str, tags: list[dict]
    ) -> dict | None:
        """根据关键词命中数，返回与内容最匹配的 tag。"""
        best_tag = None
        best_score = 0
        for tag in tags:
            score = sum(1 for kw in tag.get("keywords", []) if kw in content)
            if score > best_score:
                best_score = score
                best_tag = tag
        return best_tag

    def _compute_hash(self, text: str) -> str:
        return hashlib.md5(text.strip().encode()).hexdigest()

    def _is_duplicate(self, text: str, source_type: str = 'default') -> bool:
        h = self._compute_hash(text)
        seen = self._seen_hashes.setdefault(source_type, set())
        if h in seen:
            return True
        seen.add(h)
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
        source_type = metadata.get('source_type', 'default')
        if len(text) <= self.max_chunk_size:
            truncated = self._truncate(text)
            if not self._is_duplicate(truncated, source_type):
                chunks.append({**metadata, "content": truncated, "char_count": len(truncated)})
            return chunks

        start = 0
        while start < len(text):
            end = min(start + self.max_chunk_size, len(text))
            chunk_text = text[start:end]

            if len(chunk_text) < self.min_chunk_size and chunks:
                last_content = chunks[-1]["content"]
                if len(last_content) + len(chunk_text) <= self.max_chunk_size:
                    chunks[-1] = {**chunks[-1], "content": last_content + chunk_text, "char_count": len(last_content) + len(chunk_text)}
                    break
                # 合并会超长，作为独立小块追加

            truncated = self._truncate(chunk_text)
            if not self._is_duplicate(truncated, source_type):
                chunk_id = hashlib.md5(
                    f"{source_type}:{metadata.get('subject', '')}:{metadata.get('chapter_title', '')}:{truncated[:200]}".encode("utf-8")
                ).hexdigest()
                chunks.append({**metadata, "id": chunk_id, "content": truncated, "char_count": len(truncated)})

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

    # 知识点语义切分的超长阈值
    KNOWLEDGE_MAX_CHUNK = 1500
    KNOWLEDGE_MIN_CHUNK = 10

    def chunk_textbook_by_knowledge(
        self, text: str, tags: dict, metadata: dict | None = None
    ) -> list[dict]:
        """按知识点语义边界切分教材。

        Args:
            text: 教材 Markdown 全文
            tags: knowledge_tags 字典 {tag_id: {id, label, keywords, section, sectionName}}
            metadata: 基础元数据（subject, chapter 等）

        Returns:
            切分后的 chunk 列表，每个 chunk 对应一个知识点
        """
        if not text or not text.strip():
            logger.warning("Empty textbook text provided for knowledge chunking")
            return []

        metadata = metadata or {}
        base_meta = {
            "source_type": "textbook",
            "subject": metadata.get("subject", ""),
            "chapter": metadata.get("chapter", ""),
        }

        # 无 tags 时退化为原 chunk_textbook
        if not tags:
            logger.info("No knowledge tags provided, falling back to chunk_textbook")
            return self.chunk_textbook(text, metadata)

        # 1. 解析 full.md 的 section 结构
        sections = self._parse_sections(text)
        section_map = {s["section"]: s for s in sections}

        # 2. 按 section 分组 tags
        tags_by_section: dict[str, list[dict]] = {}
        for tag_id, tag_data in tags.items():
            sec = tag_data.get("section", "")
            if sec:
                tags_by_section.setdefault(sec, []).append(tag_data)

        # 3. 匹配 section → tag → 内容
        all_chunks: list[dict] = []
        matched_tags: set[str] = set()

        for sec_num, sec_tags in tags_by_section.items():
            sec_data = section_map.get(sec_num)
            if sec_data is None or not sec_data.get("content", "").strip():
                # 尝试匹配父 section（如 tag section="3.4" 但 md 只有 "3.4.1"，
                # 或 section 内容为空仅有子节）
                parent_sections = [
                    s for s in sections if s["section"].startswith(sec_num + ".")
                ]
                if parent_sections:
                    sec_data = {
                        "section": sec_num,
                        "title": sec_num,
                        "content": "\n\n".join(s["content"] for s in parent_sections),
                        "level": 1,
                    }
                else:
                    logger.warning("No matching section '%s' in textbook for tags: %s", sec_num, [t["id"] for t in sec_tags])
                    continue

            # 细分：同 section 多 tag
            sub_results = self._split_section_by_tags(
                sec_data["content"], sec_tags, sec_num
            )

            for sub in sub_results:
                tag_id = sub["tag_id"]
                tag_data = next(t for t in sec_tags if t["id"] == tag_id)
                matched_tags.add(tag_id)
                content = sub["content"]

                # 超长知识点在边界内细分
                if len(content) > self.KNOWLEDGE_MAX_CHUNK:
                    sub_chunks = self._chunk_with_overlap(
                        content,
                        {**base_meta, "source_type": "textbook"},
                    )
                    for idx, sc in enumerate(sub_chunks):
                        sc.update({
                            "id": tag_id if len(sub_chunks) == 1 else f"{tag_id}-{idx}",
                            "node_id": tag_id,
                            "section": sec_num,
                            "section_name": tag_data.get("sectionName", ""),
                            "keywords": tag_data.get("keywords", []),
                        })
                    all_chunks.extend(sub_chunks)
                elif len(content) < self.KNOWLEDGE_MIN_CHUNK:
                    # 太短，跳过
                    logger.debug("Skipping short knowledge chunk: %s (%d chars)", tag_id, len(content))
                    continue
                else:
                    chunk = {
                        **base_meta,
                        "id": tag_id,
                        "node_id": tag_id,
                        "section": sec_num,
                        "section_name": tag_data.get("sectionName", ""),
                        "content": content,
                        "char_count": len(content),
                        "keywords": tag_data.get("keywords", []),
                    }
                    all_chunks.append(chunk)

        logger.info("Knowledge-aware chunking: %d tags matched, %d chunks produced", len(matched_tags), len(all_chunks))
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

            if self._is_duplicate(content, "question"):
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

            if self._is_duplicate(content, "knowledge_tag"):
                continue

            chunk = {
                "source_type": "knowledge_tag",
                "id": tag_id,
                "tag_id": tag_id,
                "section": tag_data.get("section", ""),
                "section_name": tag_data.get("sectionName", ""),
                "content": content,
                "char_count": len(content),
            }
            chunks.append(chunk)

        logger.info("Knowledge tags chunked into %d pieces", len(chunks))
        return chunks

    def reset(self, source_type: str = None):
        if source_type:
            self._seen_hashes.pop(source_type, None)
        else:
            self._seen_hashes.clear()
