"""
RAG 引擎 — 核心检索增强生成逻辑

工作流（以"针对当前题目的智能答疑"为例）：

  用户问："FCFS 调度算法的平均等待时间怎么算？"
       │
       ▼
  ┌───────────────────────────────────────────────────┐
  │  1. 检索教材知识点                                  │
  │     query = "FCFS调度算法 平均等待时间"              │
  │     → 找到 "调度算法" 章节下的 FCFS 相关内容         │
  └───────────────────┬───────────────────────────────┘
                      │
  ┌───────────────────▼───────────────────────────────┐
  │  2. 检索相似题目                                    │
  │     → 找到含 FCFS 调度算法的历史题目 + 解析          │
  └───────────────────┬───────────────────────────────┘
                      │
  ┌───────────────────▼───────────────────────────────┐
  │  3. 构建 System Prompt                              │
  │     - 角色设定：考研辅导老师                          │
  │     - 注入教材知识点（来源标记）                      │
  │     - 注入相似题目 + 解析                            │
  │     - 当前题目的上下文                                │
  └───────────────────┬───────────────────────────────┘
                      │
  ┌───────────────────▼───────────────────────────────┐
  │  4. 调 LLM 生成回答                                 │
  │     - 给出详细解题步骤                               │
  │     - 关联教材知识点                                 │
  │     - 举一反三的变式                                 │
  └───────────────────┬───────────────────────────────┘
                      │
                      ▼
            { answer: "...", sources: [...] }
"""

from __future__ import annotations
import logging
from typing import Optional

from config import settings
from embedder import Embedder
from vector_store import VectorStore
from llm_client import LLMClient
from models import CurrentQuestion, ChatMessage, SourceItem

logger = logging.getLogger(__name__)

# 学科名映射
SUBJECT_NAMES = {
    "data-structure": "数据结构",
    "operating-system": "操作系统",
    "computer-organization": "计算机组成原理",
    "computer-network": "计算机网络",
    "circuit": "电路分析",
}

DIFFICULTY_NAMES = {
    "easy": "简单",
    "medium": "中等",
    "hard": "困难",
}

PROMPT_TEMPLATE = """你是一位专注于 408 计算机考研的资深辅导老师。请严谨、清晰地回答学生的问题。

## 身份设定
- 教龄 10 年以上的考研专业课讲师
- 深谙 408 考试大纲和历年命题规律
- 善于用通俗的语言解释抽象概念

## 回答要求
1. **优先使用参考资料**：下面的「参考资料」是教材原文或题库解析，请优先引用
2. **标注来源**：引用参考资料时，用 📖 标记；你自己的补充用 💡 标记
3. **结构清晰**：使用列表、分层标题组织内容
4. **考点关联**：指出这道题在考研中对应的考点、考查频率和难度
5. **举一反三**：给出 1-2 道类似的变式题（带答案），方便练习
6. **避坑提示**：指出常见的错误理解和易混知识点{question_context}

## 参考资料

### 📚 教材知识点
以下是与当前问题相关的教材内容，按相关性从高到低排列：
{textbook_context}

### 📝 相关题目
以下是与当前问题相似的历史题目及其解析：
{question_context_section}

## 参考格式
按以下结构回答：
1. **考点分析** — 题目对应的知识点
2. **详细解答** — 分步解析
3. **关联知识** — 相关知识点串联
4. **变式训练** — 类似题目
5. **常见误区** — 学生易错点"""


class RAGEngine:
    """RAG 检索增强生成引擎"""

    def __init__(
        self,
        embedder: Embedder,
        vector_store: VectorStore,
        llm_client: LLMClient,
    ):
        self.embedder = embedder
        self.vector_store = vector_store
        self.llm_client = llm_client

    def ask(
        self,
        question: str,
        subject: Optional[str] = None,
        history: Optional[list[ChatMessage]] = None,
    ) -> tuple[str, list[SourceItem]]:
        """
        通用 RAG 问答

        Args:
            question: 用户的问题
            subject:  可选，限定学科范围
            history:  可选，对话历史

        Returns:
            (answer_text, source_list)
        """
        textbook_results = self.vector_store.search_textbook(
            question, settings.RETRIEVAL_TOP_K, subject
        )
        question_results = self.vector_store.search_questions(
            question, settings.RETRIEVAL_TOP_K, subject
        )

        sources = self._build_sources(textbook_results + question_results)
        system_prompt = self._build_system_prompt(
            textbook_results, question_results, question_context=""
        )
        answer = self.llm_client.chat(system_prompt, question, history)

        return answer, sources

    def ask_with_question(
        self,
        question: str,
        current_question: CurrentQuestion,
        subject: Optional[str] = None,
        history: Optional[list[ChatMessage]] = None,
    ) -> tuple[str, list[SourceItem]]:
        """
        针对特定题目的智能答疑

        与普通问答的区别：
          1. 检索时用"题目原文 + 用户问题"做 query，更精准
          2. Prompt 中包含当前题目的完整上下文
          3. 优先找出与本题知识点相关的教材内容和相似题目
        """
        subject_name = SUBJECT_NAMES.get(current_question.subject or subject or "",
                                         current_question.subject or "")

        combined_query = f"{current_question.question} {question}"
        textbook_results = self.vector_store.search_textbook(
            combined_query, settings.RETRIEVAL_TOP_K, subject or current_question.subject
        )
        question_results = self.vector_store.search_questions(
            current_question.question, settings.RETRIEVAL_TOP_K + 2,
            subject or current_question.subject
        )

        own_result = None
        filtered_question_results = []
        for qr in question_results:
            if qr["id"] == current_question.id:
                own_result = qr
            else:
                filtered_question_results.append(qr)

        subject_display = SUBJECT_NAMES.get(subject or current_question.subject or "",
                                            subject or current_question.subject or "")

        options_text = ""
        if current_question.options:
            options_lines = []
            for opt in current_question.options:
                options_lines.append(f"  {opt}")
            options_text = "\n".join(options_lines)

        question_context = f"""

### 当前题目
**学科**: {subject_name}
**难度**: {DIFFICULTY_NAMES.get(current_question.difficulty, current_question.difficulty)}

**题目**:
{current_question.question}

**选项**:
{options_text}

**正确答案**: {current_question.answer}

**解析**: {current_question.explanation or "暂无解析"}
"""

        sources = self._build_sources(textbook_results + filtered_question_results)

        system_prompt = self._build_system_prompt(
            textbook_results,
            filtered_question_results,
            question_context=question_context,
        )

        user_prompt = f"""学生正在做上面这道题，提出了以下问题：

{question}

请结合当前题目的上下文和参考资料，给出有针对性的辅导。"""

        answer = self.llm_client.chat(system_prompt, user_prompt, history)

        return answer, sources

    # ─── 内部方法 ──────────────────────────────────────

    def _build_system_prompt(
        self,
        textbook_results: list[dict],
        question_results: list[dict],
        question_context: str = "",
    ) -> str:
        """构建带 RAG 上下文的 System Prompt"""

        textbook_context = ""
        if textbook_results:
            lines = []
            for i, r in enumerate(textbook_results, 1):
                chapter = r.get("chapter", "") or r["metadata"].get("chapter", "")
                title = r.get("title", "")
                content = r["content"][:500]
                lines.append(
                    f"[{i}] {title}（{chapter}）\n"
                    f"    相关度：{r['relevance']:.1%}\n"
                    f"    {content}"
                )
            textbook_context = "\n\n".join(lines)
        else:
            textbook_context = "（未检索到直接相关的教材内容）"

        question_context_section = ""
        if question_results:
            lines = []
            for i, r in enumerate(question_results[:3], 1):
                content = r["content"][:400]
                lines.append(f"[{i}] {content}")
            question_context_section = "\n\n".join(lines)
        else:
            question_context_section = "（未检索到相似题目）"

        return PROMPT_TEMPLATE.format(
            textbook_context=textbook_context,
            question_context_section=question_context_section,
            question_context=question_context,
        )

    def _build_sources(
        self,
        results: list[dict],
    ) -> list[SourceItem]:
        """将检索结果转为 SourceItem 列表"""
        seen = set()
        sources = []
        for r in results:
            rid = r.get("id", "")
            if rid in seen:
                continue
            seen.add(rid)
            sources.append(SourceItem(
                title=r.get("title", ""),
                relevance=float(r.get("relevance", 0)),
                excerpt=r["content"][:300],
                source_type=r.get("source_type", ""),
            ))
        return sources[:5]
