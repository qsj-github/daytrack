"""
给教材 PDF 注入书签（outline）元数据。

读取 ds_pdf_page_map.json 的章节→页码映射，用 pypdf 给 PDF 添加层级目录：
  第1章 绪论
    1.1 数据结构的基本概念
    1.2 算法和算法评价

注入后 PDF.js viewer（及其他 PDF 阅读器）的左侧大纲面板会自动显示目录树，
点击章节标题直接跳转，无需前端代码改动。

用法:
    pip install pypdf
    python scripts/inject_pdf_bookmarks.py

输入:
    - public/data/textbooks/数据结构.pdf （原 PDF，无书签）
    - src/data/textbook/ds_pdf_page_map.json （章节→页码映射）

输出:
    - public/data/textbooks/数据结构.pdf （覆盖，带书签）
"""

import json
import sys
from pathlib import Path

try:
    from pypdf import PdfReader, PdfWriter
except ImportError:
    print("ERROR: 请先安装 pypdf: pip install pypdf", file=sys.stderr)
    sys.exit(1)


# 项目根目录（脚本位于 scripts/ 下）
ROOT = Path(__file__).resolve().parent.parent
TEXTBOOK_DIR = ROOT / "public" / "data" / "textbooks"
PAGE_MAP_PATH = ROOT / "src" / "data" / "textbook" / "ds_pdf_page_map.json"


def load_page_map() -> dict:
    """加载章节→页码映射"""
    if not PAGE_MAP_PATH.exists():
        raise FileNotFoundError(f"找不到页码映射文件: {PAGE_MAP_PATH}")
    with open(PAGE_MAP_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def inject_bookmarks(pdf_path: Path, page_map: dict) -> int:
    """
    给单个 PDF 注入书签。

    Args:
        pdf_path: PDF 文件路径（会被覆盖）
        page_map: ds_pdf_page_map.json 解析后的字典

    Returns:
        注入的书签总数
    """
    if not pdf_path.exists():
        raise FileNotFoundError(f"找不到 PDF 文件: {pdf_path}")

    reader = PdfReader(str(pdf_path))
    writer = PdfWriter(clone_from=reader)

    # 清除原有书签（若有）
    if writer.outline:
        writer.outline = []

    chapter_map = page_map.get("chapterPageMap", {})
    section_map = page_map.get("sectionPageMap", {})
    pdf_files = page_map.get("pdfFiles", [])

    # 找到当前 PDF 在 pdfFiles 中的索引
    pdf_filename = pdf_path.name
    pdf_index = next(
        (i for i, f in enumerate(pdf_files) if f["file"] == pdf_filename),
        None,
    )
    if pdf_index is None:
        print(f"  跳过 {pdf_filename}：未在 pdfFiles 中配置")
        return 0

    bookmark_count = 0

    # 遍历主章，按章号升序
    for chapter_num_str in sorted(chapter_map.keys(), key=int):
        chapter_info = chapter_map[chapter_num_str]
        if chapter_info.get("pdfIndex") != pdf_index:
            continue

        # pypdf 的 page_number 是 0-based
        chapter_page = int(chapter_info["page"]) - 1
        chapter_title = f"第{chapter_num_str}章 {chapter_info.get('title', '')}"

        # 添加主章书签（顶层）
        chapter_outline = writer.add_outline_item(
            title=chapter_title,
            page_number=chapter_page,
        )
        bookmark_count += 1

        # 添加该章下的小节书签（子层）
        chapter_num = int(chapter_num_str)
        for section_key in sorted(section_map.keys()):
            # section_key 形如 "1.1"，取主章号
            parts = section_key.split(".")
            if len(parts) < 2:
                continue
            if int(parts[0]) != chapter_num:
                continue

            section_info = section_map[section_key]
            if section_info.get("pdfIndex") != pdf_index:
                continue

            section_page = int(section_info["page"]) - 1
            section_title = section_info.get("title", section_key)
            # 估算的小节标注一下
            if section_info.get("estimated"):
                section_title = f"{section_key} {section_title} (估算)"

            writer.add_outline_item(
                title=f"{section_key} {section_title}",
                page_number=section_page,
                parent=chapter_outline,
            )
            bookmark_count += 1

    # 覆盖原文件
    with open(pdf_path, "wb") as f:
        writer.write(f)

    print(f"  {pdf_filename}: 注入 {bookmark_count} 个书签")
    return bookmark_count


def main():
    print("=== 教材 PDF 书签注入工具 ===")

    # 1. 加载页码映射
    print(f"加载页码映射: {PAGE_MAP_PATH}")
    page_map = load_page_map()
    print(f"  PDF 文件数: {len(page_map.get('pdfFiles', []))}")
    print(f"  主章数: {len(page_map.get('chapterPageMap', {}))}")
    print(f"  小节数: {len(page_map.get('sectionPageMap', {}))}")

    # 2. 确认 pypdf 版本（调试用）
    import pypdf
    print(f"pypdf 版本: {pypdf.__version__}")

    # 3. 对每个 PDF 注入书签
    total_bookmarks = 0
    for pdf_file_info in page_map.get("pdfFiles", []):
        pdf_filename = pdf_file_info["file"]
        pdf_path = TEXTBOOK_DIR / pdf_filename
        print(f"\n处理: {pdf_path}")
        total_bookmarks += inject_bookmarks(pdf_path, page_map)

    print(f"\n=== 完成：共注入 {total_bookmarks} 个书签 ===")
    print("提示：刷新浏览器（Ctrl+Shift+R 清缓存），打开教材页查看左侧大纲面板")


if __name__ == "__main__":
    main()
