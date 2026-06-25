"""Tests for TextChunker."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

import pytest
from chunker import TextChunker


@pytest.fixture
def chunker():
    c = TextChunker(max_chunk_size=1000, min_chunk_size=500, overlap_size=100)
    yield c
    c.reset()


class TestChunkTextbook:
    def test_normal_input(self, chunker):
        text = "# 第一章 数据结构\n\n" + "数据结构是计算机科学中的一门重要学科。" * 30
        metadata = {"subject": "数据结构", "chapter": "1"}
        chunks = chunker.chunk_textbook(text, metadata)
        assert len(chunks) > 0
        assert all("content" in c for c in chunks)
        assert all("source_type" in c for c in chunks)
        assert all(c["source_type"] == "textbook" for c in chunks)

    def test_empty_input(self, chunker):
        assert chunker.chunk_textbook("") == []
        assert chunker.chunk_textbook("   ") == []
        assert chunker.chunk_textbook(None) == []

    def test_long_text_truncation(self, chunker):
        long_text = "a" * 2000
        chunks = chunker.chunk_textbook(long_text, {})
        for chunk in chunks:
            assert len(chunk["content"]) <= 1000

    def test_duplicate_filtering(self, chunker):
        text = "重复内容。" * 100
        chunks1 = chunker.chunk_textbook(text, {})
        count1 = len(chunks1)
        chunks2 = chunker.chunk_textbook(text, {})
        assert len(chunks2) < count1

    def test_latex_preserved(self, chunker):
        text = "# 公式\n\n$E = mc^2$ 是质能方程。$$\\int_0^1 x dx = \\frac{1}{2}$$"
        chunks = chunker.chunk_textbook(text, {})
        combined = " ".join(c["content"] for c in chunks)
        assert "$E = mc^2$" in combined

    def test_metadata_preserved(self, chunker):
        text = "# 测试\n\n内容。" * 50
        metadata = {"subject": "数据结构", "chapter": "1.1", "page": 10}
        chunks = chunker.chunk_textbook(text, metadata)
        for chunk in chunks:
            assert chunk["subject"] == "数据结构"
            assert chunk["chapter"] == "1.1"
            assert chunk["page"] == 10

    def test_chapter_splitting(self, chunker):
        text = "# 第一章\n\n内容一\n\n## 1.1 节\n\n内容二\n\n## 1.2 节\n\n内容三"
        chunks = chunker.chunk_textbook(text, {})
        assert len(chunks) >= 1


class TestChunkQuestions:
    def test_normal_questions(self, chunker):
        questions = [
            {
                "id": "q-001",
                "type": "choice",
                "question": "什么是数据结构？",
                "options": ["A. 数据的组织方式", "B. 算法"],
                "answer": "A",
                "explanation": "数据结构是数据的组织方式。",
                "subject": "数据结构",
                "chapter": "1.1",
                "nodeId": "ds-1.1",
            }
        ]
        chunks = chunker.chunk_questions(questions)
        assert len(chunks) == 1
        assert chunks[0]["id"] == "q-001"
        assert "什么是数据结构" in chunks[0]["content"]

    def test_empty_questions(self, chunker):
        assert chunker.chunk_questions([]) == []

    def test_question_with_images(self, chunker):
        questions = [
            {
                "id": "q-img",
                "type": "choice",
                "question": "看图回答",
                "options": ["A. 1", "B. 2"],
                "answer": "A",
                "explanation": "",
                "subject": "数据结构",
                "chapter": "1.1",
                "nodeId": "ds-1.1",
                "relatedImages": ["/data/exams/img.png"],
            }
        ]
        chunks = chunker.chunk_questions(questions)
        assert chunks[0]["has_images"] is True
        assert "/data/exams/img.png" in chunks[0]["image_paths"]


class TestChunkKnowledgeTags:
    def test_normal_tags(self, chunker):
        tags = {
            "ds-1.1": {
                "id": "ds-1.1",
                "label": "数据结构的基本概念",
                "keywords": ["数据结构", "逻辑结构"],
                "section": "1.1",
                "sectionName": "基本概念",
            }
        }
        chunks = chunker.chunk_knowledge_tags(tags)
        assert len(chunks) == 1
        assert chunks[0]["tag_id"] == "ds-1.1"
        assert "数据结构" in chunks[0]["content"]

    def test_empty_tags(self, chunker):
        assert chunker.chunk_knowledge_tags({}) == []

    def test_multiple_tags(self, chunker):
        tags = {
            f"tag-{i}": {
                "id": f"tag-{i}",
                "label": f"标签{i}",
                "keywords": [f"关键词{i}"],
                "section": f"{i}.1",
                "sectionName": f"章节{i}",
            }
            for i in range(5)
        }
        chunks = chunker.chunk_knowledge_tags(tags)
        assert len(chunks) == 5


class TestParseSections:
    def test_basic_sections(self, chunker):
        text = "## 1.1 数据结构的基本概念\n\n内容A\n\n## 1.2 算法\n\n内容B"
        sections = chunker._parse_sections(text)
        assert len(sections) == 2
        assert sections[0]["section"] == "1.1"
        assert sections[0]["title"] == "1.1 数据结构的基本概念"
        assert "内容A" in sections[0]["content"]
        assert sections[1]["section"] == "1.2"

    def test_sub_sections(self, chunker):
        text = "## 1.1 概念\n\n## 1.1.1 子概念\n\n子内容\n\n## 1.1.2 三要素\n\n要素内容"
        sections = chunker._parse_sections(text)
        assert len(sections) == 3
        assert sections[0]["section"] == "1.1"
        assert sections[1]["section"] == "1.1.1"
        assert sections[2]["section"] == "1.1.2"

    def test_chapter_heading(self, chunker):
        text = "## 第1章\n\n## 绪论\n\n## 1.1 概念\n\n内容"
        sections = chunker._parse_sections(text)
        # "第1章" and "绪论" have no section number, should not produce section entries
        assert len(sections) == 1
        assert sections[0]["section"] == "1.1"

    def test_no_sections(self, chunker):
        text = "纯文本内容没有标题"
        sections = chunker._parse_sections(text)
        assert len(sections) == 0

    def test_unnumbered_heading(self, chunker):
        text = "## 1.1 概念\n\n## 1. 数据\n\n数据内容\n\n## 1.1.2 三要素\n\n要素内容"
        sections = chunker._parse_sections(text)
        # "1. 数据" has no standard section number, content goes into section 1.1
        assert len(sections) == 2
        assert sections[0]["section"] == "1.1"
        assert "数据内容" in sections[0]["content"]
        assert sections[1]["section"] == "1.1.2"
