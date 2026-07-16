"""
给 4 科教材 PDF 注入书签（outline）元数据。

遍历 src/data/textbook/{ds,os,co,network}_pdf_page_map.json，
用 pypdf 给对应 PDF 添加层级目录（主章 → 小节）。

注入后 PDF.js viewer 的左侧大纲面板自动显示目录树，点击章节标题直接跳转。

用法:
    pip install pypdf
    python scripts/inject_pdf_bookmarks.py
"""

import json
import sys
from pathlib import Path

try:
    from pypdf import PdfReader, PdfWriter
except ImportError:
    print("ERROR: 请先安装 pypdf: pip install pypdf", file=sys.stderr)
    sys.exit(1)

ROOT = Path(__file__).resolve().parent.parent
TEXTBOOK_DIR = ROOT / "public" / "data" / "textbooks"
PAGE_MAP_DIR = ROOT / "src" / "data" / "textbook"

# 4 科 page_map 文件列表
PAGE_MAP_FILES = [
    "ds_pdf_page_map.json",
    "os_pdf_page_map.json",
    "co_pdf_page_map.json",
    "network_pdf_page_map.json",
]


def inject_bookmarks(pdf_path: Path, page_map: dict) -> int:
    """给单个 PDF 注入书签，返回书签总数"""
    if not pdf_path.exists():
        print(f"  [跳过] PDF 不存在: {pdf_path}")
        return 0

    reader = PdfReader(str(pdf_path))
    # 逐页添加创建新 writer（不 clone_from，避免复制原有 outline 导致重复）
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)

    chapter_map = page_map.get("chapterPageMap", {})
    section_map = page_map.get("sectionPageMap", {})
    total_pages = len(reader.pages)

    bookmark_count = 0

    for chapter_num_str in sorted(chapter_map.keys(), key=int):
        chapter_info = chapter_map[chapter_num_str]
        chapter_page = int(chapter_info["page"]) - 1
        # 页码超出 PDF 范围时夹紧
        if chapter_page >= total_pages:
            chapter_page = total_pages - 1
        chapter_title = f"第{chapter_num_str}章 {chapter_info.get('title', '')}"
        if chapter_info.get('estimated'):
            chapter_title += " (估算)"

        chapter_outline = writer.add_outline_item(
            title=chapter_title,
            page_number=chapter_page,
        )
        bookmark_count += 1

        # 添加该章下的小节（按数字排序，避免 "8.10" < "8.2" 的字符串排序问题）
        chapter_num = int(chapter_num_str)
        for section_key in sorted(section_map.keys(), key=lambda x: tuple(map(int, x.split('.')))):
            parts = section_key.split(".")
            if len(parts) < 2 or int(parts[0]) != chapter_num:
                continue

            section_info = section_map[section_key]
            section_page = int(section_info["page"]) - 1
            if section_page >= total_pages:
                section_page = total_pages - 1
            section_title = section_info.get("title", section_key)
            if section_info.get("estimated"):
                section_title += " (估算)"

            writer.add_outline_item(
                title=f"{section_key} {section_title}",
                page_number=section_page,
                parent=chapter_outline,
            )
            bookmark_count += 1

    with open(pdf_path, "wb") as f:
        writer.write(f)

    print(f"  {pdf_path.name}: 注入 {bookmark_count} 个书签")
    return bookmark_count


def main():
    print("=== 408 四科教材 PDF 书签注入工具 ===\n")

    total_bookmarks = 0
    for pm_file in PAGE_MAP_FILES:
        pm_path = PAGE_MAP_DIR / pm_file
        if not pm_path.exists():
            print(f"[跳过] 页码映射不存在: {pm_file}")
            continue

        with open(pm_path, "r", encoding="utf-8") as f:
            page_map = json.load(f)

        pdf_filename = page_map["pdfFiles"][0]["file"]
        pdf_path = TEXTBOOK_DIR / pdf_filename

        print(f"处理: {page_map.get('subjectName', pm_file)} → {pdf_filename}")
        total_bookmarks += inject_bookmarks(pdf_path, page_map)
        print()

    print(f"=== 完成：共注入 {total_bookmarks} 个书签 ===")
    print("提示：刷新浏览器（Ctrl+Shift+R 清缓存），打开教材页查看左侧大纲面板")


if __name__ == "__main__":
    main()
