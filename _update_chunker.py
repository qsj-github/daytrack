"""Script to update chunker.py and test_chunker.py for _parse_sections method."""
import pathlib

# ── Update chunker.py ──
chunker_path = pathlib.Path(r"F:\demo\project\worktree-feat-rag\data_pipeline\rag_embed\chunker.py")
lines = chunker_path.read_text(encoding="utf-8").splitlines(True)  # keep line endings

# Find the line with self._seen_hashes and insert after it
insert_after = None
for i, line in enumerate(lines):
    if "self._seen_hashes: dict[str, set[str]] = {}" in line:
        insert_after = i
        break

if insert_after is None:
    raise RuntimeError("Could not find insertion point in chunker.py")

new_code = '''
    # ── 标题编号正则（类属性）──
    _RE_SECTION = re.compile(r"^##\\s+(\\d+\\.\\d+(?:\\.\\d+)?)\\s+(.+)$", re.MULTILINE)
    _RE_CHAPTER = re.compile(r"^##\\s+第\\d+章")
    _RE_SKIP = re.compile(r"^##\\s+(?:【|考纲|知识框架|复习提示|本节)")

    def _parse_sections(self, text: str) -> list[dict]:
        """解析 Markdown 标题层级，提取 section 编号及其对应内容。

        返回列表中每个元素:
          {"section": "1.1", "title": "1.1 数据结构的基本概念", "content": "...", "level": 2}
        无编号标题（如 "第1章"、"1. 数据"）不产生独立条目，其内容归入最近的 section。
        """
        lines = text.split("\\n")
        sections: list[dict] = []
        current_section: dict | None = None
        content_lines: list[str] = []

        for line in lines:
            m = self._RE_SECTION.match(line)
            if m:
                # 保存上一个 section
                if current_section is not None:
                    current_section["content"] = "\\n".join(content_lines).strip()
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

            # 跳过章节标题、考纲等非内容标题
            if self._RE_CHAPTER.match(line) or self._RE_SKIP.match(line):
                continue

            # 其他 ## 标题（无编号）归入当前 section
            if line.startswith("## ") and not m:
                content_lines.append(line)
                continue

            if current_section is not None:
                content_lines.append(line)

        # 保存最后一个 section
        if current_section is not None:
            current_section["content"] = "\\n".join(content_lines).strip()
            sections.append(current_section)

        return sections
'''

lines.insert(insert_after + 1, new_code + "\n")
chunker_path.write_text("".join(lines), encoding="utf-8")
print("chunker.py updated")

# ── Update test_chunker.py ──
test_path = pathlib.Path(r"F:\demo\project\worktree-feat-rag\data_pipeline\rag_embed\tests\test_chunker.py")
test_content = test_path.read_text(encoding="utf-8")

test_append = '''

class TestParseSections:
    def test_basic_sections(self, chunker):
        text = "## 1.1 数据结构的基本概念\\n\\n内容A\\n\\n## 1.2 算法\\n\\n内容B"
        sections = chunker._parse_sections(text)
        assert len(sections) == 2
        assert sections[0]["section"] == "1.1"
        assert sections[0]["title"] == "1.1 数据结构的基本概念"
        assert "内容A" in sections[0]["content"]
        assert sections[1]["section"] == "1.2"

    def test_sub_sections(self, chunker):
        text = "## 1.1 概念\\n\\n## 1.1.1 子概念\\n\\n子内容\\n\\n## 1.1.2 三要素\\n\\n要素内容"
        sections = chunker._parse_sections(text)
        assert len(sections) == 3
        assert sections[0]["section"] == "1.1"
        assert sections[1]["section"] == "1.1.1"
        assert sections[2]["section"] == "1.1.2"

    def test_chapter_heading(self, chunker):
        text = "## 第1章\\n\\n## 绪论\\n\\n## 1.1 概念\\n\\n内容"
        sections = chunker._parse_sections(text)
        # "第1章" and "绪论" have no section number, should not produce section entries
        assert len(sections) == 1
        assert sections[0]["section"] == "1.1"

    def test_no_sections(self, chunker):
        text = "纯文本内容没有标题"
        sections = chunker._parse_sections(text)
        assert len(sections) == 0

    def test_unnumbered_heading(self, chunker):
        text = "## 1.1 概念\\n\\n## 1. 数据\\n\\n数据内容\\n\\n## 1.1.2 三要素\\n\\n要素内容"
        sections = chunker._parse_sections(text)
        # "1. 数据" has no standard section number, content goes into section 1.1
        assert len(sections) == 2
        assert sections[0]["section"] == "1.1"
        assert "数据内容" in sections[0]["content"]
        assert sections[1]["section"] == "1.1.2"
'''

test_content = test_content.rstrip() + "\n" + test_append
test_path.write_text(test_content, encoding="utf-8")
print("test_chunker.py updated")
