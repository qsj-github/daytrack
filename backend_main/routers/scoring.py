"""Essay scoring router — 代理 LLM 评分，复用鉴权与限流。"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator
from sqlalchemy.orm import Session

from auth import get_current_user, User, _is_paid_active
from models import get_db, check_rate_limit, record_usage
from services.llm_scorer import LLMScorer, ScoringRequest, ScoringResult, ScoringParseError
from config import LLM_API_KEY, LLM_MODEL

router = APIRouter(prefix="/api/score", tags=["scoring"])

# 全局单例 scorer（避免每次请求重新构造）
scorer = LLMScorer(api_key=LLM_API_KEY, model=LLM_MODEL)

# 允许评分的题型
_ALLOWED_TYPES = {"essay", "short-answer", "translation", "writing"}


class SubScoreDTO(BaseModel):
    subId: str
    label: str
    maxScore: float
    score: float


class ScoringResponse(BaseModel):
    score: float
    maxScore: float
    subScores: List[SubScoreDTO]


class ScoringRequestBody(BaseModel):
    questionId: str
    questionType: str
    questionText: str
    referenceAnswer: str
    userAnswer: str
    maxScore: float

    @field_validator("maxScore")
    @classmethod
    def validate_max_score(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("maxScore 必须大于 0")
        return v


def _is_paid(user: User) -> bool:
    if getattr(user, "is_admin", False):
        return True
    return _is_paid_active(user)


@router.post("/essay", response_model=ScoringResponse)
async def score_essay(
    body: ScoringRequestBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # 1. 限流（独立 scoring 端点，复用 check_rate_limit）
    allowed, err_msg, _usage = check_rate_limit(db, str(user.id), "scoring", _is_paid(user))
    if not allowed:
        raise HTTPException(status_code=429, detail=err_msg)

    # 2. 题型校验（在端点内校验以返回 400 而非 Pydantic 默认的 422）
    if body.questionType not in _ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"questionType 必须是 {sorted(_ALLOWED_TYPES)} 之一，当前: {body.questionType}",
        )

    req = ScoringRequest(
        questionId=body.questionId,
        questionType=body.questionType,
        questionText=body.questionText,
        referenceAnswer=body.referenceAnswer,
        userAnswer=body.userAnswer,
        maxScore=body.maxScore,
    )

    # 3. 调用 LLM（最多重试 1 次）
    last_err = None
    for attempt in range(2):
        try:
            result: ScoringResult = await scorer.score(req)
            # 成功才记 usage
            record_usage(db, str(user.id), "scoring")
            return ScoringResponse(
                score=result.score,
                maxScore=result.maxScore,
                subScores=[SubScoreDTO(**s.to_dict()) for s in result.subScores],
            )
        except ScoringParseError as e:
            last_err = e
            continue  # 重试
        except Exception as e:
            # 网络错误等不重试
            raise HTTPException(status_code=503, detail=f"LLM 服务不可用: {type(e).__name__}")

    raise HTTPException(status_code=502, detail=f"LLM 评分解析失败: {last_err}")
