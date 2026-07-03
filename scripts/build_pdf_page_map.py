"""
教材章节 → PDF 页码映射构建工具（基于 MinerU content_list.json）

支持 408 四科教材（数据结构/操作系统/计算机组成原理/计算机网络）。
每科教材 PDF 是扫描版（无文本层、无书签），利用 MinerU OCR 结果建立章节-页码映射。

每科 PDF 分前后两段做了 MinerU OCR，各自输出 content_list.json：
  - 前半段：page_idx 0-199，对应 PDF 第 1-200 页（offset=0）
  - 后半段：page_idx 0-N，对应 PDF 第 201-N 页（offset=200）

算法原理：
1. 遍历两份 content_list 的 text block，匹配章节标题正则：
   - 主章："第N章" 或 "第N章 标题"
   - 小节："N.M" 或 "N.M 标题"
2. 页码 = page_idx + 1 + offset（后半段加 200 偏移）
3. 主章标题 OCR 丢失时，用小节 X.1 的页码回退
4. 未匹配的小节用相邻已匹配小节插值估算（标注 estimated）

输出：src/data/textbook/{ds,os,co,network}_pdf_page_map.json
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUESTIONS_DIR = ROOT / "src" / "data" / "questions"
OUTPUT_DIR = ROOT / "src" / "data" / "textbook"

# 四科配置：每科含两份 content_list（前半段 + 后半段），各自带页码偏移
SUBJECTS = [
    {
        "key": "ds",
        "name": "数据结构",
        "pdf_file": "数据结构.pdf",
        "total_pages": 399,
        "knowledge_tags_file": QUESTIONS_DIR / "ds_knowledge_tags.json",
        "content_lists": [
            {"path": QUESTIONS_DIR / "2026数据结构.pdf-39428177-716a-4ed2-8d87-69d9ef89ba21" / "c001fb57-ac04-40e7-8a6c-6dc26d7f9455_content_list.json", "offset": 0},
            {"path": QUESTIONS_DIR / "2026数据结构.pdf-28109134-3f35-4c07-90ce-bb6285279b9d" / "8c08ca9f-3347-478e-8388-5f7f35565b23_content_list.json", "offset": 200},
        ],
        "output": OUTPUT_DIR / "ds_pdf_page_map.json",
        "chapter_titles": {
            1: "绪论", 2: "线性表", 3: "栈、队列和数组", 4: "串",
            5: "树与二叉树", 6: "图", 7: "查找", 8: "排序",
        },
    },
    {
        "key": "os",
        "name": "操作系统",
        "pdf_file": "操作系统.pdf",
        "total_pages": 359,
        "knowledge_tags_file": QUESTIONS_DIR / "os_knowledge_tags.json",
        "content_lists": [
            {"path": QUESTIONS_DIR / "2026操作系统_removed_cropped-compressed.pdf-1daa5888-e09c-43b3-b249-bf778ca8f78a" / "84e50faf-18a4-40ba-9577-d7b458339a81_content_list.json", "offset": 0},
            {"path": QUESTIONS_DIR / "2026操作系统_removed_cropped-compressed.pdf-a5e9cbd6-05f7-4d12-aa87-c238c7b8b2e8" / "2d447dec-042b-444b-ad43-c765e29dde05_content_list.json", "offset": 200},
        ],
        "output": OUTPUT_DIR / "os_pdf_page_map.json",
        "chapter_titles": {
            1: "计算机系统概述", 2: "进程与线程", 3: "内存管理",
            4: "文件管理", 5: "输入输出（I/O）管理",
        },
    },
    {
        "key": "co",
        "name": "计算机组成原理",
        "pdf_file": "计算机组成原理.pdf",
        "total_pages": 336,
        "knowledge_tags_file": QUESTIONS_DIR / "co_knowledge_tags.json",
        "content_lists": [
            {"path": QUESTIONS_DIR / "2026计算机组成原理-.pdf-e935472b-8867-4744-bdad-52e212900220" / "56c1be60-841a-4b4f-95ae-21971149a559_content_list.json", "offset": 0},
            {"path": QUESTIONS_DIR / "2026计算机组成原理-.pdf-27d4a108-7756-435c-aea9-4a2b910da7e8" / "276b4503-e9b7-40e2-96cd-96447864bf05_content_list.json", "offset": 200},
        ],
        "output": OUTPUT_DIR / "co_pdf_page_map.json",
        "chapter_titles": {
            1: "计算机系统概述", 2: "数据的表示和运算", 3: "存储器层次结构",
            4: "指令系统", 5: "中央处理器（CPU）", 6: "总线", 7: "输入输出系统",
        },
    },
    {
        "key": "network",
        "name": "计算机网络",
        "pdf_file": "计算机网络.pdf",
        "total_pages": 299,
        "knowledge_tags_file": QUESTIONS_DIR / "network_knowledge_tags.json",
        "content_lists": [
            {"path": QUESTIONS_DIR / "2026计算机网络-compressed_removed_cropped.pdf-086c6268-d6e8-4583-a5b5-86e6159e0dca" / "778ab7c9-ae8f-407f-8688-2ba7e5e773c0_content_list.json", "offset": 0},
            {"path": QUESTIONS_DIR / "2026计算机网络-compressed_removed_cropped.pdf-d95c65a8-d719-4d50-846b-8e241fa6bdcd" / "a0856df3-4b50-4d9d-9195-e4dc438cf05a_content_list.json", "offset": 200},
        ],
        "output": OUTPUT_DIR / "network_pdf_page_map.json",
        "chapter_titles": {
            1: "计算机网络体系结构", 2: "物理层", 3: "数据链路层",
            4: "网络层", 5: "传输层", 6: "应用层",
        },
    },
]

# 章节标题正则
RE_CHAPTER = re.compile(r'^第\s*([0-9一二三四五六七八九十]+)\s*章')
RE_SECTION = re.compile(r'^([0-9])\.([0-9])\.?\s*')

CN_NUM = {'一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
          '六': 6, '七': 7, '八': 8, '九': 9, '十': 10}


def to_arabic(s: str) -> int:
    if s.isdigit():
        return int(s)
    if s in CN_NUM:
        return CN_NUM[s]
    if len(s) == 2 and s[0] == '十':
        return 10 + CN_NUM.get(s[1], 0)
    if len(s) == 2 and s[1] == '十':
        return CN_NUM.get(s[0], 0) * 10
    return 0


def is_chapter_title(text: str):
    text = text.strip()
    m = RE_CHAPTER.match(text)
    if m:
        num = to_arabic(m.group(1))
        if 1 <= num <= 20:
            return num
    return None


def is_section_title(text: str):
    text = text.strip()
    m = RE_SECTION.match(text)
    if m:
        ch = int(m.group(1))
        sec = int(m.group(2))
        if 1 <= ch <= 20 and 1 <= sec <= 20 and len(text) <= 30:
            return (ch, sec)
    return None


def load_valid_sections(knowledge_tags_path: Path):
    """读取 knowledge_tags.json，返回 (valid_sections 集合, section_name 映射)。
    只为这些 section 生成 page_map，避免生成书里不存在的「估算」小节。
    """
    if not knowledge_tags_path.exists():
        print(f"  [警告] knowledge_tags.json 不存在: {knowledge_tags_path.name}")
        return set(), {}

    with open(knowledge_tags_path, encoding='utf-8') as f:
        tags = json.load(f)

    valid = set()
    names = {}
    for entry in tags.values():
        sec = entry.get('section', '').strip()
        if sec and sec not in valid:
            valid.add(sec)
            names[sec] = entry.get('sectionName', '') or entry.get('label', '')
    return valid, names


def build_subject_map(subject: dict):
    """为单个科目构建章节→页码映射（合并前后两段 content_list）"""
    key = subject["key"]
    name = subject["name"]
    total_pages = subject["total_pages"]
    chapter_titles = subject["chapter_titles"]

    print(f"\n{'='*60}")
    print(f"处理科目: {name} (key={key}, PDF={subject['pdf_file']}, 总页数={total_pages})")
    print(f"{'='*60}")

    # 读取 knowledge_tags.json，获取该科目实际定义的 section 集合
    valid_sections, section_names = load_valid_sections(subject["knowledge_tags_file"])
    valid_chapter_nums = {int(s.split('.')[0]) for s in valid_sections if '.' in s}
    print(f"  knowledge_tags 定义: {len(valid_sections)} 个小节, {len(valid_chapter_nums)} 个主章")

    chapters = {}  # {章号: {page, title}}
    sections = {}  # {(章,节): {page, title}}
    max_page = 0

    for cl_cfg in subject["content_lists"]:
        cl_path = cl_cfg["path"]
        offset = cl_cfg["offset"]
        if not cl_path.exists():
            print(f"  [警告] content_list.json 不存在: {cl_path.name}")
            continue

        with open(cl_path, encoding='utf-8') as f:
            blocks = json.load(f)

        print(f"\n  解析: {cl_path.parent.name[:30]}/... (offset={offset}, blocks={len(blocks)})")

        for block in blocks:
            if block.get('type') != 'text':
                continue
            text = block.get('text', '').strip()
            if not text:
                continue
            page = block.get('page_idx', 0) + 1 + offset
            max_page = max(max_page, page)

            # 匹配主章标题
            ch_num = is_chapter_title(text)
            if ch_num is not None and ch_num not in chapters:
                title = re.sub(r'^第\s*[0-9一二三四五六七八九十]+\s*章\s*', '', text).strip()
                # 标题过长说明误匹配（正文含"第N章"引用），跳过
                if len(title) > 40:
                    continue
                chapters[ch_num] = {
                    'pdfIndex': 0,
                    'page': page,
                    'title': title or chapter_titles.get(ch_num, ''),
                }
                print(f"    [主章] 第{ch_num}章 {title} → 第{page}页")
                continue

            # 匹配小节标题
            sec_match = is_section_title(text)
            if sec_match is not None:
                ch, sec = sec_match
                sec_key = f'{ch}.{sec}'
                if sec_key not in sections:
                    title = re.sub(r'^[0-9]\.[0-9]\.?\s*', '', text).strip()
                    sections[sec_key] = {
                        'pdfIndex': 0,
                        'page': page,
                        'title': title or text,
                    }
                    print(f"    [小节] {sec_key} {title} → 第{page}页")

    print(f"\n  MinerU 合并覆盖: 第1-{max_page}页 (PDF 总 {total_pages} 页)")

    # 过滤前：记录每章第一个 MinerU 匹配小节的页码（用于主章回退，即使该小节被过滤）
    raw_first_section_page = {}
    for sec_key in sorted(sections.keys(), key=lambda x: tuple(int(n) for n in x.split('.'))):
        ch = int(sec_key.split('.')[0])
        if ch not in raw_first_section_page:
            raw_first_section_page[ch] = sections[sec_key]['page']

    # 过滤：只保留 knowledge_tags 里定义的 section，丢弃 MinerU 误匹配的多余小节
    if valid_sections:
        dropped = {k: v for k, v in sections.items() if k not in valid_sections}
        for dk in dropped:
            print(f"  [过滤] 丢弃不在 knowledge_tags 的小节: {dk} {dropped[dk].get('title', '')}")
        sections = {k: v for k, v in sections.items() if k in valid_sections}

    # 主章标题回退：用该章第一个已匹配小节页码；若无，用过滤前的原始页码
    for ch in valid_chapter_nums:
        if ch not in chapters:
            # 优先用过滤后 sections 里该章最小 section 号的页码
            ch_sections = sorted(
                [(int(s.split('.')[1]), s) for s in sections if int(s.split('.')[0]) == ch],
            )
            if ch_sections:
                first_sec_key = ch_sections[0][1]
                fallback_page = sections[first_sec_key]['page']
                fallback_source = first_sec_key
            elif ch in raw_first_section_page:
                fallback_page = raw_first_section_page[ch]
                fallback_source = 'MinerU 原始匹配'
            else:
                continue
            chapters[ch] = {
                'pdfIndex': 0,
                'page': fallback_page,
                'title': chapter_titles.get(ch, f'第{ch}章'),
            }
            print(f"  [主章回退] 第{ch}章 {chapter_titles.get(ch)} → 第{fallback_page}页 (基于 {fallback_source})")

    # 对未匹配的主章用延伸估算（仅对 knowledge_tags 定义的章）
    matched_chapter_nums = set(chapters.keys())
    unmatched_chapters = sorted(valid_chapter_nums - matched_chapter_nums)
    if unmatched_chapters and chapters:
        max_chapter = max(chapters.keys())
        last_page = chapters[max_chapter]['page']
        remaining_pages = total_pages - last_page
        avg_chapter_pages = max(10, remaining_pages // (len(unmatched_chapters) + 1))
        for ch in unmatched_chapters:
            est_page = min(last_page + avg_chapter_pages, total_pages)
            chapters[ch] = {
                'pdfIndex': 0,
                'page': est_page,
                'title': chapter_titles.get(ch, f'第{ch}章'),
            }
            print(f"  [主章插值] 第{ch}章 {chapter_titles.get(ch)} → 第{est_page}页")
            last_page = est_page

    # 对 knowledge_tags 定义但 MinerU 未匹配的小节，用相邻已匹配小节插值
    sorted_matched = sorted(sections.items(), key=lambda x: tuple(int(n) for n in x[0].split('.')))
    for sec_key in sorted(valid_sections, key=lambda x: tuple(int(n) for n in x.split('.'))):
        if sec_key in sections:
            continue
        ch_str, sec_str = sec_key.split('.')
        ch, sec = int(ch_str), int(sec_str)
        prev_match = None
        next_match = None
        for s, info in sorted_matched:
            s_parts = s.split('.')
            s_ch, s_sec = int(s_parts[0]), int(s_parts[1])
            if s_ch == ch:
                if s_sec < sec:
                    prev_match = (s, info)
                elif s_sec > sec:
                    next_match = (s, info)
                    break
        if prev_match:
            est_page = prev_match[1]['page'] + 3
        elif next_match:
            est_page = max(chapters.get(ch, {}).get('page', 1), next_match[1]['page'] - 3)
        else:
            est_page = chapters.get(ch, {}).get('page', 1)
        sections[sec_key] = {
            'pdfIndex': 0,
            'page': est_page,
            'title': section_names.get(sec_key, f'{ch}.{sec}'),
        }
        print(f"  [小节插值] {sec_key} {section_names.get(sec_key, '')} → 第{est_page}页 (MinerU 未匹配)")

    # 用 knowledge_tags 的 sectionName 修正小节标题（MinerU OCR 标题可能有噪声）
    for sec_key in sections:
        clean_name = section_names.get(sec_key)
        if clean_name:
            sections[sec_key]['title'] = clean_name

    # 构建输出
    chapter_page_map = {}
    for ch_num in sorted(chapters.keys()):
        info = chapters[ch_num]
        entry = {'pdfIndex': info['pdfIndex'], 'page': info['page'], 'title': info['title']}
        if info.get('estimated'):
            entry['estimated'] = True
        chapter_page_map[str(ch_num)] = entry

    section_page_map = {}
    for sec in sorted(sections.keys(), key=lambda x: tuple(int(n) for n in x.split('.'))):
        info = sections[sec]
        entry = {'pdfIndex': info['pdfIndex'], 'page': info['page'], 'title': info['title']}
        if info.get('estimated'):
            entry['estimated'] = True
        section_page_map[sec] = entry

    output = {
        'subject': key,
        'subjectName': name,
        'pdfFiles': [{'file': subject['pdf_file'], 'startPage': 1, 'endPage': total_pages}],
        'chapterPageMap': chapter_page_map,
        'sectionPageMap': section_page_map,
        'generatedBy': 'build_pdf_page_map.py (based on MinerU content_list.json + knowledge_tags.json, merged 2 parts)',
        'note': '仅包含 knowledge_tags.json 定义的 section；MinerU 未匹配的小节用相邻小节插值，标题取自 knowledge_tags',
        'mineruCoverage': f'第1-{max_page}页',
        'totalPages': total_pages,
    }

    subject["output"].parent.mkdir(parents=True, exist_ok=True)
    with open(subject["output"], 'w', encoding='utf-8') as f:
        json.dump(output, f, ensure_ascii=False, indent=2)

    print(f"\n  输出: {subject['output'].name}")
    print(f"  主章映射: {len(chapter_page_map)} 条")
    print(f"  小节映射: {len(section_page_map)} 条 (全部来自 knowledge_tags 定义)")


if __name__ == '__main__':
    print("=== 408 四科教材章节页码映射构建工具 ===")
    for subject in SUBJECTS:
        build_subject_map(subject)
    print(f"\n=== 全部完成，输出目录: {OUTPUT_DIR} ===")
