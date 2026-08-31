"""Essay scoring router — 代理 LLM 评分，使用独立限流配额。"""
import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from auth import get_current_user, User, is_paid_or_admin
from models import get_db, refund_usage, try_consume_scoring_quota
from services.llm_scorer import LLMScorer, ScoringRequest, ScoringResult, ScoringParseError
from config import LLM_API_KEY, LLM_MODEL, ENABLE_AI

logger = logging.getLogger("daytrack.scoring")

router = APIRouter(prefix="/api/score", tags=["scoring"])

scorer = LLMScorer(api_key=LLM_API_KEY, model=LLM_MODEL)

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
    questionId: str = Field(..., min_length=1, max_length=128)
    questionType: str
    questionText: str = Field(..., min_length=1, max_length=8000)
    referenceAnswer: str = Field(..., min_length=1, max_length=8000)
    userAnswer: str = Field(..., min_length=1, max_length=5000)
    maxScore: float

    @field_validator("questionType")
    @classmethod
    def validate_question_type(cls, v: str) -> str:
        if v not in _ALLOWED_TYPES:
            raise ValueError(
                f"questionType 必须是 {sorted(_ALLOWED_TYPES)} 之一，当前: {v}"
            )
        return v

    @field_validator("maxScore")
    @classmethod
    def validate_max_score(cls, v: float) -> float:
        if v <= 0 or v > 100:
            raise ValueError("maxScore 必须在 0-100 之间")
        return v


@router.post("/essay", response_model=ScoringResponse)
async def score_essay(
    body: ScoringRequestBody,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not ENABLE_AI:
        return JSONResponse(
            status_code=503,
            content={"error": "AI 评分维护中", "detail": "AI 评分功能暂时关闭进行维护，请稍后重试"},
        )
    # 短答案短路：极短答案直接 0 分，不调 LLM 也不消耗配额
    # （与 llm_scorer.score 内的短路逻辑一致）
    if len(body.userAnswer.strip()) < 5:
        return ScoringResponse(
            score=0,
            maxScore=body.maxScore,
            subScores=[SubScoreDTO(subId="1", label="整题", maxScore=body.maxScore, score=0)],
        )

    # 原子额度扣减：单条语句同时完成窗口检查与用量记录（见 models.try_consume_scoring_quota）
    allowed, err_msg, info, usage_id = try_consume_scoring_quota(
        db, user.id, is_paid_or_admin(user)
    )
    if not allowed:
        return JSONResponse(
            status_code=429,
            content={"error": err_msg, "detail": info},
        )

    req = ScoringRequest(
        questionId=body.questionId,
        questionType=body.questionType,
        questionText=body.questionText,
        referenceAnswer=body.referenceAnswer,
        userAnswer=body.userAnswer,
        maxScore=body.maxScore,
    )

    last_err = None
    for attempt in range(2):
        try:
            result: ScoringResult = await scorer.score(req)
            return ScoringResponse(
                score=result.score,
                maxScore=result.maxScore,
                subScores=[SubScoreDTO(**s.to_dict()) for s in result.subScores],
            )
        except ScoringParseError as e:
            last_err = e
            continue
        except Exception as e:
            logger.error("Scoring failed for user=%s question=%s: %s", user.id, body.questionId, e, exc_info=True)
            refund_usage(db, usage_id)
            raise HTTPException(status_code=503, detail="LLM 评分服务暂时不可用")

    refund_usage(db, usage_id)
    raise HTTPException(status_code=502, detail="LLM 评分解析失败，请稍后重试")
