"""LLM-based essay scoring service.

封装 prompt 组装、LLM 调用、响应解析逻辑。不直接处理 HTTP/鉴权/限流。
"""
import json
import re
from dataclasses import dataclass, field
from typing import List, Optional

import httpx

from config import (
    LLM_API_KEY,
    LLM_BASE_URL,
    LLM_MODEL,
    LLM_MAX_TOKENS,
    LLM_TIMEOUT_SECONDS,
)


@dataclass
class SubScore:
    subId: str
    label: str
    maxScore: float
    score: float

    def to_dict(self) -> dict:
        return {
            "subId": self.subId,
            "label": self.label,
            "maxScore": self.maxScore,
            "score": self.score,
        }


@dataclass
class ScoringResult:
    score: float
    maxScore: float
    subScores: List[SubScore] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "score": self.score,
            "maxScore": self.maxScore,
            "subScores": [s.to_dict() for s in self.subScores],
        }


@dataclass
class ScoringRequest:
    questionId: str
    questionType: str          # 'essay' | 'short-answer' | 'translation' | 'writing'
    questionText: str
    referenceAnswer: str
    userAnswer: str
    maxScore: float


class ScoringParseError(Exception):
    """LLM 返回内容无法解析为有效评分结果。"""


# 翻译/写作题的额外评分要点
_TRANSLATION_HINT = (
    "本题是翻译或写作题，评分要点：语义忠实度、关键术语翻译准确性、表达流畅度、"
    "语法正确性。允许表达方式与参考答案不同，但语义须一致。"
)

# 算法/代码题的额外评分要点
_CODE_HINT = (
    "本题包含算法或代码，评分要点：思路正确性、代码可运行性、边界条件处理、"
    "时间/空间复杂度分析准确性。允许变量名和实现细节与参考答案不同。"
)


def _is_code_question(question_text: str) -> bool:
    keywords = ["算法", "代码", "C 语言", "C++", "C/C++", "伪代码", "编程", "实现"]
    return any(k in question_text for k in keywords)


class LLMScorer:
    """LLM 评分器：组装 prompt → 调 LLM → 解析响应。"""

    def __init__(self, api_key: str = LLM_API_KEY, model: str = LLM_MODEL):
        self.api_key = api_key
        self.model = model
        self.model_version = model
        # 惰性创建并复用 httpx 客户端（避免每次评分都新建连接/TLS 握手）
        self._client: httpx.AsyncClient | None = None

    async def aclose(self) -> None:
        """关闭共享客户端（应用关闭时调用）。"""
        if self._client is not None:
            client, self._client = self._client, None
            await client.aclose()

    def build_prompt(self, req: ScoringRequest) -> str:
        """按题型组装 prompt。"""
        hints = []
        if req.questionType in ("translation", "writing"):
            hints.append(_TRANSLATION_HINT)
        if _is_code_question(req.questionText):
            hints.append(_CODE_HINT)
        hint_block = "\n".join(f"- {h}" for h in hints) if hints else "- 严格按参考答案的关键知识点和过程得分点给分"

        return f"""你是一位严格的考研阅卷老师。请根据以下信息对学生的作答评分。

【题目】
{req.questionText}

【参考答案】
{req.referenceAnswer}

【学生答案】
{req.userAnswer}

【题目满分】{req.maxScore} 分

【评分要求】
{hint_block}
- 若题目包含 (1)(2)(3) 或 1）2）3）等多小问结构，按小问分步给分
- 不要给出评分理由、点评或解释，只返回 JSON
- 各小问得分之和必须等于总分

【输出格式】严格返回如下 JSON（不要包裹 markdown 代码块）：
{{
  "score": <总分>,
  "maxScore": {req.maxScore},
  "subScores": [
    {{ "subId": "1", "label": "<小问名称>", "maxScore": <小问满分>, "score": <小问得分> }}
  ]
}}

若题目无明确小问结构，subScores 返回单元素数组，subId="1"，label="整题"。
"""

    def parse_llm_response(self, raw: str, max_score: float) -> ScoringResult:
        """严格 JSON 解析 + schema 校验 + clamp。"""
        text = self._extract_json(raw)
        try:
            data = json.loads(text)
        except (json.JSONDecodeError, TypeError) as e:
            raise ScoringParseError(f"LLM 返回非合法 JSON: {e}")

        if not isinstance(data, dict):
            raise ScoringParseError("LLM 返回顶层不是对象")

        if "subScores" not in data or not isinstance(data["subScores"], list):
            raise ScoringParseError("LLM 返回缺少 subScores 数组")

        sub_scores: List[SubScore] = []
        for i, item in enumerate(data["subScores"]):
            if not isinstance(item, dict):
                raise ScoringParseError(f"subScores[{i}] 不是对象")
            try:
                sub_max = float(item["maxScore"])
                sub_score = float(item["score"])
            except (KeyError, ValueError, TypeError) as e:
                raise ScoringParseError(f"subScores[{i}] 字段缺失或类型错误: {e}")
            # clamp 子分数到 [0, sub_max]
            sub_score = max(0.0, min(sub_score, sub_max))
            sub_scores.append(SubScore(
                subId=str(item.get("subId", str(i + 1))),
                label=str(item.get("label", f"小问{i+1}")),
                maxScore=sub_max,
                score=sub_score,
            ))

        # 总分优先用 subScores 之和（避免 LLM 报的总分与子和不一致）
        total_from_subs = sum(s.score for s in sub_scores)
        if "score" in data:
            declared_total = float(data["score"])
            # 若声明总分与子和差异较大（>0.5），以子和为准
            if abs(declared_total - total_from_subs) > 0.5:
                total = total_from_subs
            else:
                total = declared_total
        else:
            total = total_from_subs

        # clamp 总分到 [0, max_score]
        total = max(0.0, min(total, max_score))

        return ScoringResult(score=total, maxScore=max_score, subScores=sub_scores)

    @staticmethod
    def _extract_json(raw: str) -> str:
        """从可能的 markdown 代码块中提取 JSON 文本。"""
        if not isinstance(raw, str):
            raise ScoringParseError("LLM 返回非字符串")
        s = raw.strip()
        # 去除 ```json ... ``` 或 ``` ... ``` 包裹
        m = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```\s*$", s, re.DOTALL)
        if m:
            return m.group(1).strip()
        return s

    async def score(self, req: ScoringRequest) -> ScoringResult:
        """调 LLM 评分。失败抛 ScoringParseError 或 httpx 异常。"""
        if not self.api_key:
            raise ScoringParseError("LLM_API_KEY 未配置")
        if len(req.userAnswer.strip()) < 5:
            # 用户答案极短，直接返回 0 分，不消耗 LLM 额度
            return ScoringResult(
                score=0,
                maxScore=req.maxScore,
                subScores=[SubScore(subId="1", label="整题", maxScore=req.maxScore, score=0)],
            )

        prompt = self.build_prompt(req)
        payload = {
            "model": self.model,
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": LLM_MAX_TOKENS,
            "temperature": 0.1,  # 评分要稳定，温度低
        }
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=LLM_TIMEOUT_SECONDS)
        resp = await self._client.post(
            f"{LLM_BASE_URL}/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"},
            json=payload,
        )
        resp.raise_for_status()
        data = resp.json()

        try:
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as e:
            raise ScoringParseError(f"LLM 响应结构异常: {e}")

        return self.parse_llm_response(content, req.maxScore)
