"""LLM scorer unit tests (prompt building + response parsing, no real LLM calls)."""
import json
import pytest
from services.llm_scorer import LLMScorer, ScoringRequest, ScoringParseError, ScoringResult


@pytest.fixture
def scorer():
    return LLMScorer(api_key="test-key", model="glm-4-flash")


@pytest.fixture
def essay_request():
    return ScoringRequest(
        questionId="exam-2018-041",
        questionType="essay",
        questionText="（13 分）(1) 给出算法思想。(2) 用 C 语言描述。(3) 说明复杂度。",
        referenceAnswer="1）思路... 2）代码... 3）O(n)",
        userAnswer="我的答案...",
        maxScore=13,
    )


def test_build_prompt_contains_required_sections(scorer, essay_request):
    prompt = scorer.build_prompt(essay_request)
    assert "【题目】" in prompt
    assert "【参考答案】" in prompt
    assert "【学生答案】" in prompt
    assert "13" in prompt
    assert "JSON" in prompt


def test_build_prompt_translation_emphasizes_fidelity(scorer):
    req = ScoringRequest(
        questionId="t1",
        questionType="translation",
        questionText="Translate to Chinese: ...",
        referenceAnswer="参考译文...",
        userAnswer="用户译文...",
        maxScore=15,
    )
    prompt = scorer.build_prompt(req)
    assert "语义忠实度" in prompt or "翻译" in prompt


def test_parse_response_normal_json(scorer, essay_request):
    raw = json.dumps({
        "score": 9,
        "maxScore": 13,
        "subScores": [
            {"subId": "1", "label": "思路", "maxScore": 4, "score": 3},
            {"subId": "2", "label": "代码", "maxScore": 6, "score": 4},
            {"subId": "3", "label": "复杂度", "maxScore": 3, "score": 2},
        ],
    })
    result = scorer.parse_llm_response(raw, essay_request.maxScore)
    assert result.score == 9
    assert result.maxScore == 13
    assert len(result.subScores) == 3


def test_parse_response_markdown_wrapped(scorer, essay_request):
    raw = "```json\n" + json.dumps({
        "score": 5,
        "maxScore": 13,
        "subScores": [{"subId": "1", "label": "整题", "maxScore": 13, "score": 5}],
    }) + "\n```"
    result = scorer.parse_llm_response(raw, essay_request.maxScore)
    assert result.score == 5


def test_parse_response_clamps_overscore(scorer, essay_request):
    raw = json.dumps({
        "score": 100,
        "maxScore": 13,
        "subScores": [{"subId": "1", "label": "整题", "maxScore": 13, "score": 100}],
    })
    result = scorer.parse_llm_response(raw, essay_request.maxScore)
    assert result.score == 13  # clamped
    assert result.subScores[0].score == 13


def test_parse_response_clamps_negative(scorer, essay_request):
    raw = json.dumps({
        "score": -5,
        "maxScore": 13,
        "subScores": [{"subId": "1", "label": "整题", "maxScore": 13, "score": -5}],
    })
    result = scorer.parse_llm_response(raw, essay_request.maxScore)
    assert result.score == 0


def test_parse_response_recomputes_total_if_mismatch(scorer, essay_request):
    """subScores 总和与 score 不一致时，按 subScores 重算总分。"""
    raw = json.dumps({
        "score": 999,
        "maxScore": 13,
        "subScores": [
            {"subId": "1", "label": "a", "maxScore": 5, "score": 3},
            {"subId": "2", "label": "b", "maxScore": 8, "score": 5},
        ],
    })
    result = scorer.parse_llm_response(raw, essay_request.maxScore)
    assert result.score == 8  # 3 + 5


def test_parse_response_invalid_json_raises(scorer, essay_request):
    with pytest.raises(ScoringParseError):
        scorer.parse_llm_response("not json at all", essay_request.maxScore)


def test_parse_response_missing_fields_raises(scorer, essay_request):
    with pytest.raises(ScoringParseError):
        scorer.parse_llm_response(json.dumps({"score": 5}), essay_request.maxScore)


def test_parse_response_subscore_overscore_clamps(scorer, essay_request):
    raw = json.dumps({
        "score": 13,
        "maxScore": 13,
        "subScores": [{"subId": "1", "label": "整题", "maxScore": 5, "score": 100}],
    })
    result = scorer.parse_llm_response(raw, essay_request.maxScore)
    assert result.subScores[0].score == 5  # clamped to sub maxScore
