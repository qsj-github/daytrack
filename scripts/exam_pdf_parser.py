"""
真题试卷PDF解析脚本
使用 PaddleOCR AI Studio 异步接口
输出 PracticeQuestion 格式 JSON

用法:
  set PP_API_KEY=your_key
  python scripts/exam_pdf_parser.py
"""

import os
import sys
import json
import re
import time
import glob
import requests

# ============================================================
# 配置
# ============================================================
EXAM_DIR = r"F:\demo\project\DayTrack\src\data\exam"
OUTPUT_DIR = r"F:\demo\project\DayTrack\src\data\questions"

# AI Studio 配置
JOB_URL = "https://paddleocr.aistudio-app.com/api/v2/ocr/jobs"
MODEL = "PaddleOCR-VL-1.6"

# 从环境变量读取，如果没有则使用默认值（来自 paddle.py）
API_KEY = os.environ.get("PP_API_KEY", "3ab15725e9baa8ddb94cf3f20d524b3bf8e4c92f")


# ============================================================
# AI Studio API 调用
# ============================================================

def submit_parse_job(file_path: str, api_key: str) -> str:
    """提交PDF解析任务，返回 job_id"""
    headers = {"Authorization": f"bearer {api_key}"}

    optional_payload = {
        "useDocOrientationClassify": False,
        "useDocUnwarping": False,
        "useChartRecognition": True,  # 启用图表识别
        # 公式识别：LaTeX 输出
        "formula": {
            "enable": True,
            "model": "paddlevl-formula-v1.0",
            "output_format": "latex",
        },
        # 表格识别：Markdown 输出
        "table": {
            "enable": True,
            "model": "paddlevl-table-v1.0",
            "output_format": "markdown",
        },
        # 图片提取：高分辨率
        "image": {
            "dpi": 300,
            "format": "png",
            "quality": 100,
        },
    }

    data = {
        "model": MODEL,
        "optionalPayload": json.dumps(optional_payload),
    }

    with open(file_path, "rb") as f:
        files = {"file": f}
        resp = requests.post(JOB_URL, headers=headers, data=data, files=files)

    if resp.status_code != 200:
        raise Exception(f"提交失败 [{resp.status_code}]: {resp.text}")

    job_id = resp.json()["data"]["jobId"]
    return job_id


def poll_job_result(job_id: str, api_key: str, timeout: int = 300) -> dict:
    """轮询等待任务完成，返回结果URL"""
    headers = {"Authorization": f"bearer {api_key}"}
    start = time.time()

    while True:
        if time.time() - start > timeout:
            raise Exception("解析超时")

        resp = requests.get(f"{JOB_URL}/{job_id}", headers=headers)
        if resp.status_code != 200:
            raise Exception(f"查询失败 [{resp.status_code}]: {resp.text}")

        data = resp.json()["data"]
        state = data["state"]

        if state == "pending":
            print("  ⏳ 等待中...")
        elif state == "running":
            progress = data.get("extractProgress", {})
            total = progress.get("totalPages", "?")
            extracted = progress.get("extractedPages", "?")
            print(f"  🔄 解析中: {extracted}/{total} 页")
        elif state == "done":
            progress = data.get("extractProgress", {})
            print(f"  ✅ 完成! 共 {progress.get('extractedPages', '?')} 页")
            return data["resultUrl"]["jsonUrl"]
        elif state == "failed":
            error = data.get("errorMsg", "未知错误")
            raise Exception(f"解析失败: {error}")

        time.sleep(5)


def download_and_parse_result(jsonl_url: str) -> list[dict]:
    """下载并解析 JSONL 结果，包含版面分析区域"""
    resp = requests.get(jsonl_url)
    resp.raise_for_status()

    pages = []
    lines = resp.text.strip().split("\n")

    for line in lines:
        line = line.strip()
        if not line:
            continue

        result = json.loads(line).get("result", {})
        layout_results = result.get("layoutParsingResults", [])

        for lr in layout_results:
            # 提取版面分析区域（区分表格区、纯文本答题区、解析区）
            layout_regions = []
            for region in lr.get("layoutParsingResults", []):
                region_type = region.get("type", "unknown")
                region_bbox = region.get("bbox", [])
                region_text = region.get("text", "")
                layout_regions.append({
                    "type": region_type,
                    "bbox": region_bbox,
                    "text": region_text
                })

            page_data = {
                "markdown": lr.get("markdown", {}).get("text", ""),
                "images": {},
                "tables": [],
                "layout_regions": layout_regions,  # 版面分析区域
            }

            # 下载图片URL映射
            for img_name, img_url in lr.get("markdown", {}).get("images", {}).items():
                page_data["images"][img_name] = img_url

            pages.append(page_data)

    return pages


def parse_pdf_with_paddle(file_path: str, api_key: str) -> list[dict]:
    """完整的PDF解析流程"""
    print(f"\n📄 提交文件: {os.path.basename(file_path)}")
    print(f"   大小: {os.path.getsize(file_path) / 1024:.1f} KB")

    job_id = submit_parse_job(file_path, api_key)
    print(f"   Job ID: {job_id}")

    jsonl_url = poll_job_result(job_id, api_key)

    print("  📥 下载结果...")
    pages = download_and_parse_result(jsonl_url)
    print(f"   共 {len(pages)} 页")

    return pages


# ============================================================
# 题目解析
# ============================================================

def chinese_to_number(cn: str) -> int:
    """中文数字转阿拉伯数字"""
    cn_map = {
        "一": 1, "二": 2, "三": 3, "四": 4, "五": 5,
        "六": 6, "七": 7, "八": 8, "九": 9, "十": 10,
        "十一": 11, "十二": 12, "十三": 13, "十四": 14, "十五": 15,
        "十六": 16, "十七": 17, "十八": 18, "十九": 19, "二十": 20,
        "二十一": 21, "二十二": 22, "二十三": 23, "二十四": 24, "二十五": 25,
    }
    return cn_map.get(cn, 0)


def detect_question_type(text: str) -> str:
    """检测题目类型"""
    # 选择题：有 A/B/C/D 选项（A. B. C. D. 或 A、B、C、D）
    # 排除 "区域 D 由直线" 中的 D+空格，只匹配选项标记格式
    if re.search(r"(?<![A-Za-z])[A-D][.、．）)]", text):
        return "choice"

    # 填空题：有下划线或空括号
    if re.search(r"_{2,}|（\s*）|\(\s*\)|\▯|□", text):
        return "fill-blank"

    # 解答题：有"解"/"证明"/"求"等动词
    if re.search(r"(?:^|\n)\s*(?:解|证明|求|计算|分析|说明|讨论|推导)[：:.]", text):
        return "essay"

    # 简答题
    if re.search(r"简述|简答|说明|解释|什么是|区别", text):
        return "short-answer"

    # 编程题
    if re.search(r"编程|代码|算法|函数|程序", text):
        return "essay"

    # 默认解答题
    return "essay"


def extract_options(text: str) -> tuple[str, list[str]]:
    """提取选项，返回 (剩余内容, 选项列表)
    支持两种格式：
    1. 每行一个选项：A. xxx\nB. xxx\nC. xxx\nD. xxx
    2. 同一行选项：A. xxx B. xxx C. xxx D. xxx
    """
    # 先尝试按行分割选项（每行一个）
    line_pattern = r"(?:^|\n)\s*([A-D])[.、．）)]\s*(.+?)(?=\n\s*[A-D][.、．）)]|\Z)"
    line_matches = re.findall(line_pattern, text, re.DOTALL)

    if len(line_matches) >= 2:
        # 按行选项格式
        options = [f"{m[0]}. {m[1].strip()}" for m in line_matches]
        first_option_pos = re.search(r"(?:^|\n)\s*[A-D][.、．）)]", text)
        if first_option_pos:
            remaining = text[: first_option_pos.start()].strip()
        else:
            remaining = text
        return remaining, options

    # 尝试同行选项格式（A. xxx B. xxx C. xxx D. xxx）
    inline_pattern = r"([A-D])[.、．）)]\s*([^A-D]+?)(?=[A-D][.、．）)]|\Z)"
    inline_matches = re.findall(inline_pattern, text, re.DOTALL)

    if len(inline_matches) >= 2:
        options = [f"{m[0]}. {m[1].strip()}" for m in inline_matches]
        first_option_pos = re.search(r"[A-D][.、．）)]", text)
        if first_option_pos:
            remaining = text[: first_option_pos.start()].strip()
        else:
            remaining = text
        return remaining, options

    return text, []


def extract_answer(text: str) -> tuple[str, str | None]:
    """提取答案，返回 (剩余内容, 答案)"""
    patterns = [
        (r"【答案】[:：]?\s*(.+?)(?=【|$|\n\n)", True),
        (r"答案[:：]?\s*(.+?)(?=解析|【|$|\n\n)", True),
        (r"(?:正确)?答案[是为：:]\s*([A-D]+)", True),
        (r"(?:Answer|ANSWER)[:：]?\s*(.+?)(?=Explanation|$|\n\n)", True),
    ]

    for pattern, has_match in patterns:
        match = re.search(pattern, text, re.IGNORECASE | re.DOTALL)
        if match:
            answer = match.group(1).strip()
            # 从原文移除答案部分
            remaining = text[: match.start()] + text[match.end() :]
            return remaining.strip(), answer

    return text, None


def extract_explanation(text: str) -> tuple[str, str | None]:
    """提取解析，返回 (剩余内容, 解析)"""
    patterns = [
        r"【解析】[:：]?\s*(.+?)(?=【|得分|$)",
        r"【解】[:：]?\s*(.+?)(?=【|得分|$)",
        r"【分析】[:：]?\s*(.+?)(?=【|$)",
        r"(?:^|\n)\s*解析[:：]?\s*(.+?)(?=得分点|$)",
        r"(?:Explanation|详解)[:：]?\s*(.+?)$",
    ]

    for pattern in patterns:
        match = re.search(pattern, text, re.DOTALL | re.IGNORECASE)
        if match:
            explanation = match.group(1).strip()
            remaining = text[: match.start()]
            return remaining.strip(), explanation

    return text, None


def extract_scoring_points(text: str) -> list[dict]:
    """提取得分点"""
    scoring_points = []

    # 匹配 （3分）/ (3分) / 得3分
    pattern = r"[（(](\d+)分[）)]"
    matches = list(re.finditer(pattern, text))

    for m in matches:
        # 提取前面的描述
        start = max(0, m.start() - 200)
        context = text[start : m.start()]

        # 找最近的分隔符
        point_desc = context
        for sep in ["。", "；", "；", "\n", "，"]:
            parts = context.split(sep)
            if len(parts) > 1:
                point_desc = parts[-1].strip()
                break

        if point_desc and len(point_desc) > 3:
            scoring_points.append({"point": point_desc, "score": int(m.group(1))})

    return scoring_points


def parse_questions_from_markdown(markdown: str, page_num: int = 0) -> list[dict]:
    """从 markdown 文本中提取题目"""
    questions = []

    # 分割题目 - 支持多种题号格式
    # 1. / 1、/ 一、 / (1) / （1）/ 第1题 / ## （16）
    split_pattern = r"(?:^|\n)\s*(?:#{1,6}\s*)?(?=\d+[.、．,]|[（(]\d+[）)]|(?:[一二三四五六七八九十]+[、.])|(?:第\s*[一二三四五六七八九十\d]+\s*题))"
    chunks = re.split(split_pattern, markdown)

    for chunk in chunks:
        chunk = chunk.strip()
        if not chunk or len(chunk) < 10:
            continue

        # 提取题号（支持 ## 前缀）
        number_match = re.match(
            r"^\s*(?:#{1,6}\s*)?(?:(\d+)[.、．,]|[（(](\d+)[）)]|(?:第\s*)([一二三四五六七八九十\d]+)\s*题)",
            chunk,
        )
        number = None
        if number_match:
            num_str = (
                number_match.group(1)
                or number_match.group(2)
                or number_match.group(3)
            )
            if num_str and num_str.isdigit():
                number = int(num_str)
            elif num_str:
                number = chinese_to_number(num_str)

        # 分离各部分
        content = chunk
        answer = None
        explanation = None
        options = []
        scoring_points = []

        # 提取解析（先提取，因为它可能包含答案）
        content, explanation = extract_explanation(content)

        # 提取答案
        content, answer = extract_answer(content)

        # 提取选项
        content, options = extract_options(content)

        # 提取得分点
        scoring_points = extract_scoring_points(chunk)  # 从原始文本提取

        # 检测题型
        q_type = detect_question_type(chunk)

        # 清理内容
        content = re.sub(r"<!--.*?-->", "", content)  # 移除HTML注释
        content = re.sub(r"\n{3,}", "\n\n", content)  # 合并空行
        content = content.strip()

        if not content or len(content) < 5:
            continue

        # 跳过没有题号且不是子问题的内容（如标题、说明段落）
        if number is None and not re.match(r"^\s*[（(]\s*\d", content):
            continue

        questions.append(
            {
                "number": number,
                "type": q_type,
                "content": content,
                "options": options if options else None,
                "answer": answer,
                "explanation": explanation,
                "scoringPoints": scoring_points if scoring_points else None,
                "relatedImages": [],
                "page": page_num,
                "confidence": 0.85,
            }
        )

    # 补充题号
    for i, q in enumerate(questions):
        if q["number"] is None:
            q["number"] = i + 1

    return questions


def parse_all_pages(
    pages: list[dict], is_explanation_file: bool = False
) -> tuple[list[dict], dict[int, str], dict[int, str]]:
    """解析所有页面，返回 (题目列表, 答案映射, 解析映射)
    Args:
        pages: 页面数据列表
        is_explanation_file: 是否为解析文件（只提取答案和解析，不提取题目）
    Returns:
        (questions, answer_map, explanation_map)
        解析文件时 questions=[]，但 answer_map/explanation_map 正常返回
    """
    all_questions = []
    answer_map = {}  # 题号 -> 答案
    explanation_map = {}  # 题号 -> 解析
    math_answer_stats = {"total": 0, "success": 0, "failed": 0}  # 数学答案识别统计

    # 第一遍：提取所有答案和解析
    explanation_continuation_num = None  # 跨页解析续接追踪
    debug_pages_with_explanations = []
    for i, page in enumerate(pages):
        md = page.get("markdown", "")
        if not md:
            continue

        # 检测是否为数学类试题
        if is_math_exam(md):
            # 数学试卷：使用数学答案提取
            math_answers = extract_math_answers_from_page(md)
            if math_answers:
                math_answer_stats["total"] += len(math_answers)
                math_answer_stats["success"] += len(math_answers)
                answer_map.update(math_answers)
                print(f"   📐 数学答案提取（第{i+1}页）: {len(math_answers)} 个")

        # 同时尝试表格答案提取（用于选择题答案）
        table_answers = extract_answers_from_table(md)
        if table_answers:
            # 只添加数学答案中没有的题号
            for num, answer in table_answers.items():
                if num not in answer_map:
                    answer_map[num] = answer

        # 提取解析（原有格式：【解析】【解】标记）
        explanations = extract_explanations_from_page(md)
        explanation_map.update(explanations)

        # Pattern 4: 从"参考答案"区域提取解析（支持跨页 continuation）
        # 解释文件中所有页面都视为解析区域
        if is_explanation_file or _is_in_answer_section(md) or explanation_continuation_num is not None:
            page_explanations, last_num = _extract_explanations_from_answer_section(
                md, explanation_continuation_num
            )
            if page_explanations:
                # 合并到 explanation_map（不覆盖已有）
                for num, content in page_explanations.items():
                    if num not in explanation_map:
                        explanation_map[num] = content
                debug_pages_with_explanations.append(
                    (i + 1, list(page_explanations.keys()))
                )
                print(f"   📖 解析区域提取（第{i+1}页）: 题号 {sorted(page_explanations.keys())}")
            explanation_continuation_num = last_num

    # 输出数学答案识别统计
    if math_answer_stats["total"] > 0:
        success_rate = (math_answer_stats["success"] / math_answer_stats["total"]) * 100
        print(f"\n📊 数学答案识别统计:")
        print(f"   总数: {math_answer_stats['total']}")
        print(f"   成功: {math_answer_stats['success']}")
        print(f"   成功率: {success_rate:.1f}%")

    # 调试日志：解析区域提取统计
    if debug_pages_with_explanations:
        total_extracted = len(explanation_map)
        print(f"\n🔍 [DEBUG] 解析区域提取统计:")
        for page_num, nums in debug_pages_with_explanations:
            print(f"   第{page_num}页: 题号 {nums}")
        print(f"   总计提取解析: {total_extracted} 个")
        print(f"   最后续接题号: {explanation_continuation_num}")

    # 如果是解析文件，只返回答案和解析，不提取题目
    if is_explanation_file:
        return [], answer_map, explanation_map

    # 第二遍：提取题目（跳过解答/解析区域页面，避免重复提取）
    in_answer_section = False  # 解答区域 continuation 追踪
    in_essay_section = False   # 记述问题セクション追跡
    for i, page in enumerate(pages):
        md = page.get("markdown", "")
        if not md:
            continue

        # 跳过解答/解析区域页面（这些页面只用于提取答案和解析）
        if _is_in_answer_section(md):
            in_answer_section = True
            continue
        # 解答区域の続きページもスキップ
        if in_answer_section:
            continue

        # 記述問題セクション検出（移行ページの判定）
        if re.search(r"二[、.．]\s*综合应用题|综合应用题", md):
            # 移行ページ：選択問題（Q1-Q40）と記述問題（Q41+）が混在
            if not in_essay_section:
                in_essay_section = True
                # 移行ページ：通常の選択問題を抽出
                questions = parse_questions_from_markdown(md, i)
                all_questions.extend(questions)
                # 記述問題（Q41+）も抽出
                main_questions = _extract_main_questions_only(md, i)
                all_questions.extend(main_questions)
                continue

        # 記述問題セクション内（移行ページ以降）：主問題番号（41+）のみ抽出
        if in_essay_section:
            main_questions = _extract_main_questions_only(md, i)
            all_questions.extend(main_questions)
            continue

        questions = parse_questions_from_markdown(md, i)
        all_questions.extend(questions)

    # 合并跨页题目
    merged = merge_questions(all_questions)

    # 后处理：合并记述题的子问题到父题
    # 检测模式：Q41 (有number) 后面跟着 Q? (无number, 内容以(1)开头)
    merged = _merge_essay_subquestions(merged)

    # 后处理：记述问题セクション（Q41+）のタイプを強制的に "essay" に修正
    # OCRテキスト中の "DMA" 等の略語が [A-D] パターンにマッチして
    # "choice" と誤分類される問題を修正する
    if in_essay_section:
        for q in merged:
            if q.get("number") and q["number"] >= 41 and q.get("type") != "essay":
                q["type"] = "essay"

    # 第三遍：补充答案和解析
    for q in merged:
        num = q.get("number")
        if num:
            if not q.get("answer") and num in answer_map:
                q["answer"] = answer_map[num]
            if not q.get("explanation") and num in explanation_map:
                q["explanation"] = explanation_map[num]

    # 后处理：记述问题（essay）で answer が無い場合、explanation を answer として使用
    # 408考研の记述问题では、解説テキスト自体が答え（解法）である
    for q in merged:
        if q.get("type") == "essay" and q.get("explanation") and not q.get("answer"):
            q["answer"] = q["explanation"]

    # 调试日志：未匹配的题号
    if explanation_map:
        all_q_nums = {q.get("number") for q in merged if q.get("number")}
        matched = {q.get("number") for q in merged if q.get("explanation")}
        unmatched_q = sorted(all_q_nums - matched)
        unmatched_e = sorted(set(explanation_map.keys()) - all_q_nums)
        if unmatched_q:
            print(f"   ⚠️  有解析但未匹配的题目: {unmatched_q[:10]}{'...' if len(unmatched_q) > 10 else ''}")
        if unmatched_e:
            print(f"   ⚠️  有解析但无对应题目: {unmatched_e[:10]}{'...' if len(unmatched_e) > 10 else ''}")

    return merged, answer_map, explanation_map


def extract_answers_from_table(markdown: str) -> dict[int, str]:
    """从表格中提取答案，支持多种格式：
    1. 同一单元格：1. B
    2. 分离单元格：01. 和 D 分别在不同 td 中
    """
    answers = {}

    # 检查是否包含表格（支持带属性的 <table> 标签）
    if "<table" in markdown:
        # 提取表格内容（支持 <table> 和 <table border=1 style='...'> 等格式）
        table_pattern = r"<table[^>]*>.*?</table>"
        tables = re.findall(table_pattern, markdown, re.DOTALL)

        for table in tables:
            # 格式1: 同一单元格 "1. B"
            cell_pattern = r"<td[^>]*>(\d+)[.．]\s*([A-D])</td>"
            matches = re.findall(cell_pattern, table, re.DOTALL)
            for num_str, answer in matches:
                answers[int(num_str)] = answer

            # 格式2: 分离单元格 "01." 和 "D" 分别在相邻 td
            # 提取所有 td 内容
            td_pattern = r"<td[^>]*>(.*?)</td>"
            tds = re.findall(td_pattern, table, re.DOTALL)
            tds = [td.strip() for td in tds]

            # 遍历相邻的 td 对
            for i in range(len(tds) - 1):
                # 检查是否是题号. 格式
                num_match = re.match(r"^(\d+)[.．]$", tds[i])
                if num_match:
                    # 下一个 td 应该是答案
                    answer_match = re.match(r"^([A-D])$", tds[i + 1])
                    if answer_match:
                        num = int(num_match.group(1))
                        answers[num] = answer_match.group(1)

    # 格式3: 非表格格式，但需要更严格的匹配
    # 只匹配连续的答案序列，如 "01. D 02. D 03. B" 或 "1. B 2. D 3. C"
    # 且必须在答案区域（标题包含"答案"或"参考答案"）
    if "答案" in markdown or "参考答案" in markdown:
        # 在答案区域中提取
        answer_section = markdown
        # 尝试找到答案区域的开始
        answer_start = re.search(r"(?:答案|参考答案)", markdown)
        if answer_start:
            answer_section = markdown[answer_start.start():]

        # 匹配连续的答案序列
        pattern = r"(\d+)[.．]\s*([A-D])\s*"
        matches = re.findall(pattern, answer_section)
        for num_str, answer in matches:
            num = int(num_str)
            if 1 <= num <= 100:  # 合理的题号范围
                answers[num] = answer

    return answers


def is_math_exam(markdown: str) -> bool:
    """检测是否为数学类试题（包含数学符号或数学解析标记）"""
    # 检查是否包含数学特征符号
    math_indicators = [
        r"∫",  # 积分
        r"∑",  # 求和
        r"∏",  # 求积
        r"∂",  # 偏导
        r"√",  # 根号
        r"∞",  # 无穷
        r"π",  # 圆周率
        r"lim",  # 极限
        r"sin|cos|tan|cot|sec|csc",  # 三角函数
        r"log|ln|lg",  # 对数
        r"矩阵|行列式|向量",  # 线性代数
        r"概率|分布|期望|方差",  # 概率论
        r"微分|积分|导数",  # 微积分
        r"求|证明|计算|解方程|求极限|求导|求积分",  # 数学问题动词
        r"\\frac|\\sqrt|\\int|\\sum|\\lim",  # LaTeX数学命令
    ]

    # 检查是否包含数学符号或关键词
    has_math_content = any(re.search(pattern, markdown) for pattern in math_indicators)

    # 检查是否包含数学解析标记（如【答案】后跟数学表达式）
    has_math_answer = bool(re.search(r"【答案】\s*[^A-D]", markdown))

    # 数学试卷特征：有数学内容，或者有数学答案标记
    return has_math_content or has_math_answer


def extract_math_answer(text: str) -> str | None:
    """提取数学答案，支持数字、小数、分数、π、基础数学符号"""
    # 数学答案模式（按优先级排序）
    patterns = [
        # 分数格式：1/2, -3/4, (1/2)
        r"[-−]?\d+/\d+",
        # 带π的表达式：2π, -π/3, π/4
        r"[-−]?\d*π(?:/\d+)?",
        # 小数：3.14, -0.5, .25
        r"[-−]?\d+\.\d+",
        # 负数：-3, −5
        r"[-−]\d+",
        # 正整数：42, 100
        r"\d+",
        # 根号：√2, √3/2
        r"√\d+(?:/\d+)?",
        # 无穷：∞
        r"∞",
        # e（自然常数）
        r"e(?:\^\d+)?",
    ]

    # 尝试从【答案】标记后提取
    answer_match = re.search(r"【答案】[:：]?\s*(.+?)(?=【|$|\n\n)", text)
    if answer_match:
        answer_text = answer_match.group(1).strip()
        # 尝试匹配数学表达式
        for pattern in patterns:
            match = re.search(pattern, answer_text)
            if match:
                return match.group()

    # 尝试从"答案："后提取
    answer_match = re.search(r"答案[:：]\s*(.+?)(?=解析|【|$|\n\n)", text)
    if answer_match:
        answer_text = answer_match.group(1).strip()
        for pattern in patterns:
            match = re.search(pattern, answer_text)
            if match:
                return match.group()

    # 尝试从"="后提取（如 "= 2π"）
    answer_match = re.search(r"=\s*(.+?)(?=【|$|\n\n)", text)
    if answer_match:
        answer_text = answer_match.group(1).strip()
        for pattern in patterns:
            match = re.search(pattern, answer_text)
            if match:
                return match.group()

    return None


def extract_math_answers_from_page(markdown: str) -> dict[int, str]:
    """从数学试卷页面提取答案，支持数字、小数、分数、π等格式"""
    answers = {}

    # 模式1: 从【答案】标记提取（如 "(1)【答案】(D)" 或 "（10）【答案】 $ \frac{2}{3} $"）
    # 支持全角和半角括号
    answer_pattern = r"[（(](\d+)[）)]\s*【答案】\s*(.+?)(?=[（(]\d+[）)]|【解】|【解析】|$)"
    matches = re.finditer(answer_pattern, markdown, re.DOTALL)
    for m in matches:
        num = int(m.group(1))
        answer_text = m.group(2).strip()

        # 移除 LaTeX 数学模式标记
        answer_text = re.sub(r"\$\s*|\s*\$", "", answer_text)
        answer_text = answer_text.strip()

        # 检查是否是选择题答案（A/B/C/D）
        choice_match = re.search(r"\(?([A-D])\)?\.?", answer_text)
        if choice_match:
            answers[num] = choice_match.group(1)
        else:
            # 尝试提取数学表达式
            math_answer = extract_math_answer(answer_text)
            if math_answer:
                answers[num] = math_answer
            elif answer_text and len(answer_text) < 50:  # 避免过长的文本
                answers[num] = answer_text

    # 模式2: 从"答案："标记提取（如 "答案：2π"）
    if not answers:
        answer_section_match = re.search(r"(?:答案|参考答案|解答)[:：]?\s*\n(.*?)(?=\n\s*(?:解析|【解析】)|$)", markdown, re.DOTALL)
        if answer_section_match:
            answer_section = answer_section_match.group(1)
            pattern = r"(\d+)[.．]\s*(.+?)(?=\n\d+[.．]|\n\s*$|$)"
            matches = re.finditer(pattern, answer_section, re.DOTALL)
            for m in matches:
                num = int(m.group(1))
                answer_text = m.group(2).strip()
                # 移除 LaTeX 数学模式标记
                answer_text = re.sub(r"\$\s*|\s*\$", "", answer_text)
                answer_text = answer_text.strip()
                # 检查是否是选择题答案
                # 修正：answer_text 本身必须很短且主要就是字母，才判定为选择题答案
                # 防止从 "SqBiTNode" 或 "数组 A" 等中文解释文本中误匹配字母
                choice_match = re.search(r"^\s*\(?([A-D])\)?\.?\s*$", answer_text) if len(answer_text) < 5 else None
                if choice_match:
                    answers[num] = choice_match.group(1)
                else:
                    math_answer = extract_math_answer(answer_text)
                    if math_answer:
                        answers[num] = math_answer
                    elif answer_text and len(answer_text) < 50:
                        answers[num] = answer_text

    return answers


def _extract_main_questions_only(markdown: str, page_num: int = 0) -> list[dict]:
    """
    记述题ページから主問題番号（41-47）のみを抽出し、サブ問題(1),(2)はスキップする。
    """
    questions = []

    # 主問題番号パターン：41. 42. 43. ... （2桁で41以上）
    pattern = r"(?:^|\n)\s*(\d{2})[.．、]\s*(.*?)(?=\n\s*\d{2}[.．、]|\Z)"
    matches = list(re.finditer(pattern, markdown, re.DOTALL))

    for m in matches:
        num = int(m.group(1))
        if num < 41:
            continue  # サブ問題や選択肢番号をスキップ

        content = m.group(2).strip()
        if len(content) < 5:
            continue

        # 解析・答案・選択肢を分離
        content, explanation = extract_explanation(content)
        content, answer = extract_answer(content)
        content, options = extract_options(content)
        scoring_points = extract_scoring_points(content)
        q_type = detect_question_type(content)

        questions.append({
            "number": num,
            "type": q_type,
            "content": content.strip(),
            "options": options if options else None,
            "answer": answer,
            "explanation": explanation,
            "scoringPoints": scoring_points if scoring_points else None,
            "relatedImages": [],
            "page": page_num,
            "confidence": 0.85,
        })

    return questions


def _filter_explanation_noise(text: str) -> str:
    """过滤解析文本中的干扰内容：页码、页眉、水印、多余空白"""
    # 过滤页眉/页脚（如 "2022年计算机真题解析"、"第X页"）
    text = re.sub(r"^.*(?:第\s*\d+\s*页|20\d{2}.*真题.*解析).*$", "", text, flags=re.MULTILINE)
    # 过滤纯数字行（页码）
    text = re.sub(r"^\s*\d{1,3}\s*$", "", text, flags=re.MULTILINE)
    # 过滤广告/水印
    text = re.sub(r"^.*(?:微信|公众号|扫码|关注|www\.|http).*$", "", text, flags=re.MULTILINE)
    # 清理多余空行（保留段落结构）
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _merge_essay_subquestions(questions: list[dict]) -> list[dict]:
    """
    後処理：記述問題のサブ問題を親問題に結合する。
    パターン：Q41 (number=41) の後に Q? (number=None, 内容が(1)で始まる) が続く場合、
    サブ問題の内容を親問題に結合する。
    """
    if not questions:
        return questions

    result = []
    i = 0
    while i < len(questions):
        q = questions[i]
        num = q.get("number")

        # 有効な题号を持つ問題の場合、次のサブ問題を結合できるか確認
        if num is not None and isinstance(num, int):
            combined_text = q.get("text", "")
            j = i + 1
            # 次の問題がサブ問題（number=None, 内容が(1)で始まる）の場合、結合
            while j < len(questions):
                next_q = questions[j]
                if next_q.get("number") is None:
                    next_text = next_q.get("text", "")
                    # (1) で始まるサブ問題か確認
                    if re.match(r"^\s*\(?\s*1\s*\)?", next_text):
                        combined_text += "\n" + next_text
                        j += 1
                        continue
                break
            # 結合した内容で更新
            if j > i + 1:
                q = {**q, "text": combined_text.strip()}
            result.append(q)
            i = j
        else:
            result.append(q)
            i += 1

    return result


def _is_in_answer_section(markdown: str) -> bool:
    """检测页面是否处于解析/答案区域
    只在明确的解析/答案页面返回 True，避免误匹配题目页的 "二、综合应用题" 标题
    """
    # 必须包含"参考答案"或明确的解析标记（排除"综合应用题："这种题目页标题）
    answer_keywords = ["参考答案", "试题解析", "真题解析", "详细解析", "答案解析", "解题分析"]
    head = markdown[:500]
    return any(kw in head for kw in answer_keywords)


def _extract_explanations_from_answer_section(
    markdown: str, continuation_num: int | None = None
) -> tuple[dict[int, str], int | None]:
    """从"参考答案"/"综合应用题"区域提取解析，支持跨页 continuation
    Args:
        markdown: 页面文本
        continuation_num: 上一页最后一个解析的题号（跨页续接）
    Returns:
        (explanations, last_num) — last_num 用于下一页 continuation
    """
    explanations = {}

    # 找到"综合应用题"区域起始位置（避免误匹配"参考答案"表头）
    # 优先找 "二、综合应用题" 或 "二."，其次找 "试题解析"/"详细解析"/"真题解析"
    section_start = re.search(
        r"二[、.．]\s*综合应用题|试题解析|详细解析|解题分析|真题解析|答案解析", markdown
    )

    if not section_start:
        # 没有明确的解析区域标记 → 可能是跨页续接
        if continuation_num is not None:
            # 先剥离 HTML 标签
            clean_full = re.sub(r"<br\s*/?>", "\n", markdown)
            # 只剥离合法 HTML 标签（以字母或 / 开头），避免 <1536 等数学符号被误吃
            clean_full = re.sub(r"<[a-zA-Z/][^>]*>", "", clean_full)
            clean_full = clean_full.replace("&nbsp;", " ").replace("&amp;", "&")

            # 在文本中查找是否有新的题号出现（支持 1. 、（1） 、22) 缺左括号等格式）
            first_q = re.search(r"(?:^|\n)\(?\s*(\d{1,2})\s*[.．、]", clean_full)
            first_q_paren = re.search(r"(?:^|\n)[（(]?\s*(\d{1,2})\s*[）)]", clean_full)
            # 取更早出现的，但排除子问题编号（如 (3) 续接上页 Q44 的子问题）
            paren_is_subquestion = False
            if continuation_num is not None and first_q_paren:
                paren_num = int(first_q_paren.group(1))
                if paren_num <= continuation_num:
                    paren_is_subquestion = True

            if paren_is_subquestion:
                # first_q_paren 是子问题编号（如 (3)），跳过，用 first_q（如 45.）
                use_paren_format = False
            elif first_q_paren and (not first_q or first_q_paren.start() < first_q.start()):
                first_q = first_q_paren
                use_paren_format = True
            else:
                use_paren_format = False

            if first_q:
                # 有新题号 → 前面内容给 continuation，后面正常解析
                prefix = clean_full[:first_q.start()]
                prefix = _filter_explanation_noise(prefix)
                if prefix and len(prefix) > 10:
                    explanations[continuation_num] = prefix

                remaining = clean_full[first_q.start():]
                if use_paren_format:
                    # （数字）格式（2020数学解析格式）
                    # 支持 【解】【证明】【解析】 等多种标记
                    # 支持缺左括号：22)  支持子题号：（23）（Ⅰ）
                    pattern = r"(?:^|\n)[（(]?\s*(\d{1,2})\s*[）)]\s*(?:（[ⅠⅡⅢⅣⅤ]+）)?\s*(?:【答案】[^\n]*)?\s*\n?\s*(?:【[一-鿿]+】)?(.*?)(?=\n\s*[（(]?\s*\d{1,2}\s*[）)]|\Z)"
                else:
                    pattern = r"(?:^|\n)\(?\s*(\d{1,2})\s*[.．、]\s*(?:（\d+分）)?\s*(?:\[[一-鿿]*解[一-鿿]*\])?(.*?)(?=\n\s*\(?\s*\d{1,2}\s*[.．、]|\Z)"
                for m in re.finditer(pattern, remaining, re.DOTALL):
                    num = int(m.group(1))
                    content = _filter_explanation_noise(m.group(2))
                    if content and len(content) > 5:
                        explanations[num] = content

                if explanations:
                    return explanations, max(explanations.keys())
            else:
                # 无新题号 → 全部内容给 continuation
                content = _filter_explanation_noise(clean_full)
                if content and len(content) > 10:
                    explanations[continuation_num] = content
                    return explanations, continuation_num
        return explanations, None

    text = markdown[section_start.start():]

    # 先剥离 HTML 标签，保留文本内容，避免标签干扰正则 lookahead
    # <div style="...">45.</div> → 45.   <br> → \n
    clean_text = re.sub(r"<br\s*/?>", "\n", text)
    # 只剥离合法 HTML 标签（以字母或 / 开头），避免 <1536 等数学符号被误吃
    clean_text = re.sub(r"<[a-zA-Z/][^>]*>", "", clean_text)
    clean_text = clean_text.replace("&nbsp;", " ").replace("&amp;", "&")
    clean_text = clean_text.replace("&lt;", "<").replace("&gt;", ">")

    # 提取题号 + 解析内容
    # 支持格式：41.[解法一]  42.（8分） 43.（1）  44.
    pattern = r"(?:^|\n)\(?\s*(\d{1,2})\s*[.．、]\s*(?:（\d+分）)?\s*(?:\[[一-鿿]*解[一-鿿]*\])?(.*?)(?=\n\s*\(?\s*\d{1,2}\s*[.．、]|\Z)"
    matches = list(re.finditer(pattern, clean_text, re.DOTALL))

    # 格式2：(数字)【答案】... 【解】... 或 (数字)【解】... （2020数学解析格式）
    # 支持半角()和全角（），支持【解】【证明】【解析】等标记
    # 支持缺左括号：22)【解】  支持子题号：（23）（Ⅰ）【证明】
    if not matches:
        pattern2 = r"(?:^|\n)[（(]?\s*(\d{1,2})\s*[）)]\s*(?:（[ⅠⅡⅢⅣⅤ]+）)?\s*(?:【答案】[^\n]*)?\s*\n?\s*(?:【[一-鿿]+】)?(.*?)(?=\n\s*[（(]?\s*\d{1,2}\s*[）)]|\Z)"
        matches = list(re.finditer(pattern2, clean_text, re.DOTALL))

    if not matches:
        # 回退：更宽松的匹配（只要有数字. 就算）
        fallback_pattern = r"(?:^|\n)\(?\s*(\d{1,2})\s*[.．、]\s*"
        start_positions = []
        for m in re.finditer(fallback_pattern, clean_text):
            start_positions.append((int(m.group(1)), m.start()))

        for i, (num, start) in enumerate(start_positions):
            end = start_positions[i + 1][1] if i + 1 < len(start_positions) else len(clean_text)
            content = clean_text[start:end]
            content = re.sub(r"^\(?\s*\d{1,2}[.．、]\s*(?:\[[一-鿿]*\]|（\d+分）)?\s*", "", content)
            content = _filter_explanation_noise(content)
            if content and len(content) > 5:
                explanations[num] = content

        if explanations:
            return explanations, max(explanations.keys())

        # 仍然没有匹配 → 可能是 continuation
        if continuation_num is not None:
            content = _filter_explanation_noise(text)
            if content and len(content) > 10:
                explanations[continuation_num] = content
                return explanations, continuation_num

        return explanations, None

    for m in matches:
        num = int(m.group(1))
        content = m.group(2).strip()
        content = _filter_explanation_noise(content)
        if content and len(content) > 5:
            explanations[num] = content

    last_num = max(explanations.keys()) if explanations else continuation_num
    return explanations, last_num


def extract_explanations_from_page(markdown: str) -> dict[int, str]:
    """从页面提取解析，支持多种格式：
    1. ### 34. 【解析】
    2. (1)【解】
    3. 数字.【解】
    """
    explanations = {}

    # 格式1: ### 34. 【解析】 或 ### 34. 解析
    pattern1 = r"###\s*(\d+)[.．]\s*(?:【解析】|解析)\s*\n(.*?)(?=###\s*\d+[.．]|$)"
    matches = re.finditer(pattern1, markdown, re.DOTALL)
    for m in matches:
        num = int(m.group(1))
        explanation = m.group(2).strip()
        explanation = re.sub(r"\n{3,}", "\n\n", explanation)
        explanations[num] = explanation

    # 格式2: (1)【解】 或 (1)【解析】
    # 只匹配以 (数字) 开头的解析，避免误匹配
    pattern2 = r"\((\d+)\)\s*(?:【解】|【解析】)\s*\n(.*?)(?=\(\d+\)\s*(?:【答案】|【解】|【解析】)|$)"
    matches = re.finditer(pattern2, markdown, re.DOTALL)
    for m in matches:
        num = int(m.group(1))
        if num not in explanations:
            explanation = m.group(2).strip()
            explanation = re.sub(r"\n{3,}", "\n\n", explanation)
            explanations[num] = explanation

    # 格式3: 数字.【解】 或 数字.【解析】
    # 更严格的匹配，确保是独立的解析段落
    pattern3 = r"(?:^|\n)(\d+)[.．]\s*(?:【解】|【解析】)\s*\n(.*?)(?=\n\d+[.．]\s*(?:【答案】|【解】|【解析】)|$)"
    matches = re.finditer(pattern3, markdown, re.DOTALL)
    for m in matches:
        num = int(m.group(1))
        if num not in explanations:
            explanation = m.group(2).strip()
            explanation = re.sub(r"\n{3,}", "\n\n", explanation)
            explanations[num] = explanation

    return explanations


def merge_questions(questions: list[dict]) -> list[dict]:
    """合并跨页题目"""
    if not questions:
        return []

    merged = [questions[0]]

    for q in questions[1:]:
        last = merged[-1]

        # 题号相同 → 合并内容
        if q["number"] == last["number"]:
            last["content"] += "\n" + q["content"]
            if q.get("explanation"):
                last["explanation"] = (last.get("explanation") or "") + "\n" + q["explanation"]
            if q.get("scoringPoints"):
                existing = last.get("scoringPoints") or []
                last["scoringPoints"] = existing + q["scoringPoints"]
            continue

        # 连续的无题号内容 → 可能是同一题的延续
        if q["number"] is None and last["number"] is not None:
            # 检查是否是选项或解析的延续
            if re.match(r"^[A-D][.、．）)]", q["content"]):
                # 是选项，合并到上一题
                last["content"] += "\n" + q["content"]
                continue

        merged.append(q)

    return merged


# ============================================================
# 输出格式转换
# ============================================================

def detect_subject(filename: str) -> str:
    """根据文件名识别科目"""
    subject_map = {
        "数学": "考研数学",
        "数学二": "考研数学",
        "计算机": "408计算机统考",
        "408": "408计算机统考",
        "统考": "408计算机统考",
        "数据结构": "408计算机统考",
        "操作系统": "408计算机统考",
        "计组": "408计算机统考",
        "网络": "408计算机统考",
    }
    for key, subject in subject_map.items():
        if key in filename:
            return subject
    return "未知科目"


def detect_exam_year(filename: str) -> str:
    """提取年份"""
    match = re.search(r"(20\d{2})", filename)
    return match.group(1) if match else "未知年份"


def to_practice_question(q: dict, subject: str, chapter: str, filename: str) -> dict:
    """转换为 PracticeQuestion 格式（严格遵循大纲规范）"""
    base_name = os.path.splitext(filename)[0]
    q_type = q["type"]

    # --- 清理 options：移除尾部噪音、首尾空格 ---
    options = q.get("options")
    if options:
        cleaned = []
        for opt in options:
            opt = re.sub(r"\s*\(\s*$", "", opt)  # 移除尾部 (
            opt = re.sub(r"\n+.*$", "", opt, flags=re.DOTALL)  # 移除换行后所有内容（章节标题等）
            opt = opt.strip()
            if opt:
                cleaned.append(opt)
        options = cleaned if cleaned else None

    # --- 清理 question：只保留题干，不含选项 ---
    question = q["content"]
    # 移除题号前缀 (1) 1. 一、 等（保留题干正文）
    question = re.sub(
        r"^\s*(?:(?:第\s*)?(?:[一二三四五六七八九十\d]+)\s*[.、．题]\s*|[（(]\s*\d+\s*[）)]\s*)",
        "",
        question,
    ).strip()

    # --- 规范化 answer ---
    answer = q.get("answer")
    if q_type == "choice":
        # 选择题：answer 必须是单字母 A-D
        if answer:
            m = re.search(r"\b([A-D])\b", str(answer))
            answer = m.group(1) if m else None
        # 答案缺失时从解析中提取
        if not answer and q.get("explanation"):
            expl = q["explanation"]
            # 模式1：故选D、答案为D、正确答案是D、选D、应选(D)
            m = re.search(
                r"(?:故选|应选|答案[为是]?\s*|正确答案[为是]?\s*|选\s*)[（(]?([A-D])[）)]?",
                expl,
            )
            if m:
                answer = m.group(1)
            # 模式2：解析中提到的选项值与某个选项匹配（纯文本比较）
            if not answer and options:
                for opt in options:
                    m = re.match(r"([A-D])\.\s*(.+)", opt)
                    if m:
                        letter, value = m.group(1), m.group(2).strip()
                        clean_val = re.sub(r"\s+", "", value)
                        clean_expl = re.sub(r"\s+", "", expl)
                        if clean_val and len(clean_val) > 3 and clean_val in clean_expl:
                            answer = letter
                            break
            # 模式3：LaTeX归一化后比较（处理 \boldsymbol/\mathbf 等格式差异）
            if not answer and options:
                def _norm_latex(s: str) -> str:
                    """将LaTeX数学表达式归一化为纯文本用于比较"""
                    t = s
                    for _ in range(5):  # 处理嵌套
                        t = re.sub(r"\\[a-zA-Z]+\{([^{}]*)\}", r"\1", t)
                    t = re.sub(r"\\[a-zA-Z]+", "", t)
                    t = t.replace("{", "").replace("}", "").replace("\\", "").replace("$", "")
                    t = re.sub(r"\s+", "", t)
                    return t.lower()

                expl_norm = _norm_latex(expl)
                for opt in options:
                    m = re.match(r"([A-D])\.\s*(.+)", opt)
                    if m:
                        letter, value = m.group(1), m.group(2).strip()
                        val_norm = _norm_latex(value).strip("$")
                        if val_norm and len(val_norm) > 3 and val_norm in expl_norm:
                            answer = letter
                            break
    elif q_type == "fill-blank":
        # 填空题：answer 必须是数组，清理尾部句号
        if answer is not None:
            if isinstance(answer, str):
                answer = re.sub(r"\.\s*$", "", answer.strip())  # 移除尾部句号
                answer = [answer] if answer else []
            elif isinstance(answer, list):
                answer = [re.sub(r"\.\s*$", "", str(a).strip()) for a in answer]
                answer = [a for a in answer if a]
            else:
                answer = []
        else:
            answer = []
    elif q_type == "essay":
        # 解答题/综合题：answer 为字符串，缺失时用 explanation 补位
        if not answer or answer in ("None", "null"):
            answer = q.get("explanation", "") or ""
        # 如果 explanation 也没有，保留空字符串

    # --- 清理 explanation ---
    explanation = q.get("explanation")
    if explanation in ("None", "null"):
        explanation = None

    pq = {
        "id": f"exam-{base_name}-{q['number']:03d}",
        "type": q_type,
        "question": question,
        "options": options,
        "answer": answer,
        "explanation": explanation,
        "relatedImages": q.get("relatedImages", []),
        "subject": subject,
        "chapter": chapter,
        "difficulty": 3,
        "imageStatus": "no_image",
    }

    if q.get("scoringPoints"):
        pq["scoringPoints"] = q["scoringPoints"]

    return pq


def save_result(filename: str, questions: list[dict], pages: list[dict]):
    """保存解析结果"""
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    subject = detect_subject(filename)
    year = detect_exam_year(filename)
    chapter = f"{year}年真题"

    # 转换格式
    practice_questions = [
        to_practice_question(q, subject, chapter, filename) for q in questions
    ]

    # 保存 PracticeQuestion 格式
    base_name = os.path.splitext(filename)[0]
    output_file = os.path.join(OUTPUT_DIR, f"{base_name}_exam.json")

    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(practice_questions, f, ensure_ascii=False, indent=2)

    print(f"\n✅ 已保存: {output_file}")
    print(f"   科目: {subject}")
    print(f"   年份: {year}")
    print(f"   题目数: {len(practice_questions)}")

    # 统计
    type_stats = {}
    for q in practice_questions:
        t = q["type"]
        type_stats[t] = type_stats.get(t, 0) + 1
    print(f"   题型: {type_stats}")

    has_answer = sum(1 for q in practice_questions if q.get("answer"))
    has_explanation = sum(1 for q in practice_questions if q.get("explanation"))
    has_scoring = sum(1 for q in practice_questions if q.get("scoringPoints"))

    print(f"   有答案: {has_answer}/{len(practice_questions)}")
    print(f"   有解析: {has_explanation}/{len(practice_questions)}")
    print(f"   有得分点: {has_scoring}/{len(practice_questions)}")

    # 保存原始结果（调试用）
    raw_file = os.path.join(OUTPUT_DIR, f"{base_name}_raw.json")
    with open(raw_file, "w", encoding="utf-8") as f:
        json.dump(pages, f, ensure_ascii=False, indent=2)
    print(f"   原始结果: {raw_file}")

    return output_file


# ============================================================
# 跨文件答案关联
# ============================================================

def pair_exam_and_explanation_files(
    pdf_files: list[str],
) -> list[tuple[str, str | None]]:
    """配对真题文件与解析文件
    Returns:
        [(exam_path, explanation_path_or_None), ...]
        只返回真题文件，解析文件通过配对关联
    """
    # 分类文件
    exam_files = []  # 真题文件（含"真题"或不含"解析/答案"）
    explanation_files = []  # 纯解析文件（含"解析/答案"且不含"真题"）

    for pdf_path in pdf_files:
        filename = os.path.basename(pdf_path)
        name = filename.replace(".pdf", "")
        has_explanation = "解析" in name or "答案" in name
        has_exam = "真题" in name
        if has_explanation and not has_exam:
            explanation_files.append(pdf_path)
        else:
            exam_files.append(pdf_path)

    # 配对：为每个真题文件找对应的解析文件
    pairs = []
    used_explanations = set()

    for exam_path in exam_files:
        exam_name = os.path.basename(exam_path).replace(".pdf", "")
        # 提取年份和科目关键词
        exam_year = re.search(r"(20\d{2})", exam_name)
        exam_year_str = exam_year.group(1) if exam_year else ""

        # 数学科目关键词
        math_keywords = ["数学", "数学二", "数一", "数二", "数三"]
        exam_math = any(kw in exam_name for kw in math_keywords)

        best_match = None
        for exp_path in explanation_files:
            if exp_path in used_explanations:
                continue
            exp_name = os.path.basename(exp_path).replace(".pdf", "")
            exp_year = re.search(r"(20\d{2})", exp_name)
            exp_year_str = exp_year.group(1) if exp_year else ""

            # 年份必须匹配
            if exam_year_str and exp_year_str and exam_year_str != exp_year_str:
                continue

            # 科目关键词匹配
            exp_math = any(kw in exp_name for kw in math_keywords)
            if exam_math == exp_math:
                best_match = exp_path
                break

        if best_match:
            used_explanations.add(best_match)
            pairs.append((exam_path, best_match))
            print(f"  🔗 配对: {os.path.basename(exam_path)} ↔ {os.path.basename(best_match)}")
        else:
            pairs.append((exam_path, None))

    return pairs


def merge_answer_maps(
    exam_answers: dict[int, str],
    explanation_answers: dict[int, str],
) -> tuple[dict[int, str], list[int]]:
    """合并答案映射，真题答案优先
    Returns:
        (merged_map, synced_ids) — synced_ids 为从解析文件同步的题号列表
    """
    merged = dict(exam_answers)
    synced_ids = []

    for num, answer in explanation_answers.items():
        if num not in merged:
            merged[num] = answer
            synced_ids.append(num)

    return merged, sorted(synced_ids)


def apply_answers_to_questions(
    questions: list[dict],
    answer_map: dict[int, str],
    explanation_map: dict[int, str],
) -> list[dict]:
    """用合并后的答案和解析更新题目列表"""
    for q in questions:
        num = q.get("number")
        if num:
            if not q.get("answer") and num in answer_map:
                q["answer"] = answer_map[num]
            if not q.get("explanation") and num in explanation_map:
                q["explanation"] = explanation_map[num]
    return questions


# ============================================================
# 主函数
# ============================================================

def main():
    if not API_KEY:
        print("❌ 请设置 API Key:")
        print("   Windows: set PP_API_KEY=your_key")
        print("   Linux:   export PP_API_KEY=your_key")
        print()
        print("   或直接修改脚本中的 API_KEY 变量")
        sys.exit(1)

    # 扫描PDF
    pdf_files = glob.glob(os.path.join(EXAM_DIR, "*.pdf"))
    if not pdf_files:
        print(f"❌ 在 {EXAM_DIR} 中没有找到PDF文件")
        sys.exit(1)

    print(f"找到 {len(pdf_files)} 个PDF文件:")
    for f in pdf_files:
        print(f"  📄 {os.path.basename(f)}")

    # ============================================================
    # 第一阶段：配对 + OCR解析 + 提取答案/题目
    # ============================================================
    print(f"\n{'='*60}")
    print("📋 第一阶段：文件配对与OCR解析")
    print(f"{'='*60}")

    pairs = pair_exam_and_explanation_files(pdf_files)

    # 存储每个文件的解析结果
    # exam_data: {filename: {pages, questions, answer_map, explanation_map}}
    exam_data = {}

    for exam_path, explanation_path in pairs:
        filename = os.path.basename(exam_path)
        exam_name = filename.replace(".pdf", "")

        try:
            # --- 解析真题文件 ---
            print(f"\n📄 解析真题: {filename}")
            exam_pages = parse_pdf_with_paddle(exam_path, API_KEY)
            exam_questions, exam_answers, exam_explanations = parse_all_pages(
                exam_pages, is_explanation_file=False
            )
            print(f"   题目: {len(exam_questions)}, 答案: {len(exam_answers)}, 解析: {len(exam_explanations)}")

            # --- 解析配对的解析文件（如有）---
            exp_answers = {}
            exp_explanations = {}
            if explanation_path:
                exp_filename = os.path.basename(explanation_path)
                print(f"\n📄 解析答案文件: {exp_filename}")
                exp_pages = parse_pdf_with_paddle(explanation_path, API_KEY)
                _, exp_answers, exp_explanations = parse_all_pages(
                    exp_pages, is_explanation_file=True
                )
                print(f"   答案: {len(exp_answers)}, 解析: {len(exp_explanations)}")

            # --- 合并答案 ---
            merged_answers, synced_ids = merge_answer_maps(exam_answers, exp_answers)

            # 合并解析
            merged_explanations = dict(exam_explanations)
            exp_synced = []
            for num, exp in exp_explanations.items():
                if num not in merged_explanations:
                    merged_explanations[num] = exp
                    exp_synced.append(num)

            # --- 日志：合并对比 ---
            print(f"\n📊 答案合并结果 ({exam_name}):")
            print(f"   真题原始答案: {len(exam_answers)} 个")
            if explanation_path:
                print(f"   解析文件答案: {len(exp_answers)} 个")
                print(f"   合并后答案:   {len(merged_answers)} 个")
                if synced_ids:
                    print(f"   从解析文件同步答案的题号: {synced_ids}")
                else:
                    print(f"   无新增同步答案")
            else:
                print(f"   无配对解析文件")

            # --- 日志：解析统计 ---
            q_with_explanation = sum(1 for q in exam_questions if q.get("explanation"))
            q_total = len(exam_questions)
            explanation_rate = (q_with_explanation / q_total * 100) if q_total > 0 else 0
            print(f"\n📊 解析统计 ({exam_name}):")
            print(f"   总题目: {q_total}")
            print(f"   有解析: {q_with_explanation} ({explanation_rate:.1f}%)")
            print(f"   合并后解析映射: {len(merged_explanations)} 个")

            # --- 用合并后的答案更新题目 ---
            exam_questions = apply_answers_to_questions(
                exam_questions, merged_answers, merged_explanations
            )

            exam_data[filename] = {
                "pages": exam_pages,
                "questions": exam_questions,
                "answer_map": merged_answers,
                "explanation_map": merged_explanations,
            }

        except Exception as e:
            print(f"\n❌ 处理失败: {filename}")
            print(f"   错误: {e}")

    # ============================================================
    # 第二阶段：保存结果
    # ============================================================
    print(f"\n{'='*60}")
    print("💾 第二阶段：保存结果")
    print(f"{'='*60}")

    all_results = []
    for filename, data in exam_data.items():
        output_file = save_result(filename, data["questions"], data["pages"])
        all_results.append(
            {
                "file": filename,
                "questions": len(data["questions"]),
                "output": output_file,
            }
        )

    # 汇总
    print(f"\n{'='*60}")
    print("✅ 全部完成!")
    for r in all_results:
        print(f"  📄 {r['file']}: {r['questions']} 题 → {r['output']}")


if __name__ == "__main__":
    main()
