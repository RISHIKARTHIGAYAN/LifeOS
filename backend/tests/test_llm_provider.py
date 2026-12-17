import json
from decimal import Decimal

import httpx
import pytest

from app.core.config import Settings
from app.core.llm import (
    GeminiProvider,
    GroqProvider,
    LLMUnavailableError,
    LLMValidationError,
    UnconfiguredLLMProvider,
    get_llm_provider,
)

FAKE_GROQ_KEY = "gsk_test_secret_key_do_not_leak"
FAKE_GEMINI_KEY = "gemini_test_secret_key_do_not_leak"


def _make_settings(**overrides: object) -> Settings:
    defaults: dict[str, object] = {
        "environment": "test",
        "llm_provider": "groq",
        "groq_api_key": FAKE_GROQ_KEY,
        "groq_model": "llama-3.3-70b-versatile",
        "llm_timeout_seconds": 5,
    }
    defaults.update(overrides)
    return Settings(**defaults)


@pytest.mark.asyncio
async def test_groq_provider_valid_json_and_request_structure() -> None:
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("authorization")
        captured["body"] = json.loads(request.content.decode("utf-8"))
        payload = {
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "extracted": {
                                    "document_type": "bill",
                                    "title": "Electricity Bill",
                                    "vendor_name": "BESCOM",
                                    "amount": "1250.50",
                                    "currency_code": "INR",
                                    "suggested_action": "bill",
                                },
                                "confidence_scores": {
                                    "title": 0.95,
                                    "amount": 0.9,
                                },
                            }
                        )
                    }
                }
            ]
        }
        return httpx.Response(200, json=payload)

    provider = GroqProvider(
        _make_settings(),
        transport=httpx.MockTransport(handler),
    )
    result = await provider.extract_document_fields(
        text="BESCOM Electricity Bill Amount INR 1250.50",
        user_currency="INR",
        user_locale="en-IN",
    )

    assert captured["url"] == "https://api.groq.com/openai/v1/chat/completions"
    assert captured["auth"] == f"Bearer {FAKE_GROQ_KEY}"
    body = captured["body"]
    assert isinstance(body, dict)
    assert body["model"] == "llama-3.3-70b-versatile"
    assert body["temperature"] == 0.0
    assert body["response_format"] == {"type": "json_object"}
    messages = body["messages"]
    assert len(messages) == 2
    assert messages[0]["role"] == "system"
    assert messages[1]["role"] == "user"
    assert "<untrusted_document_text nonce=" in messages[1]["content"]
    assert "BESCOM Electricity Bill Amount INR 1250.50" in messages[1]["content"]

    assert result.provider == "groq"
    assert result.model_name == "llama-3.3-70b-versatile"
    assert result.extracted.document_type == "bill"
    assert result.extracted.title == "Electricity Bill"
    assert result.extracted.vendor_name == "BESCOM"
    assert result.extracted.amount == Decimal("1250.50")
    assert result.extracted.currency_code == "INR"
    assert result.overall_confidence == Decimal("0.925")


@pytest.mark.asyncio
async def test_groq_provider_malformed_json_raises_validation_error() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "{not valid json"}}]},
        )

    provider = GroqProvider(_make_settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMValidationError) as exc_info:
        await provider.extract_document_fields(
            text="sample", user_currency="INR", user_locale="en-IN"
        )
    assert FAKE_GROQ_KEY not in str(exc_info.value)


@pytest.mark.asyncio
async def test_groq_provider_invalid_schema_raises_validation_error() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {"extracted": {"document_type": "invalid_type"}}
                            )
                        }
                    }
                ]
            },
        )

    provider = GroqProvider(_make_settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMValidationError) as exc_info:
        await provider.extract_document_fields(
            text="sample", user_currency="INR", user_locale="en-IN"
        )
    assert FAKE_GROQ_KEY not in str(exc_info.value)


@pytest.mark.asyncio
@pytest.mark.parametrize("status_code", [429, 500])
async def test_groq_provider_temporary_http_errors_raise_unavailable(
    status_code: int,
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code, json={"error": {"message": "busy"}})

    provider = GroqProvider(_make_settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMUnavailableError) as exc_info:
        await provider.extract_document_fields(
            text="sample", user_currency="INR", user_locale="en-IN"
        )
    assert f"HTTP {status_code}" in str(exc_info.value)
    assert FAKE_GROQ_KEY not in str(exc_info.value)


@pytest.mark.asyncio
async def test_groq_provider_network_timeout_raises_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    provider = GroqProvider(_make_settings(), transport=httpx.MockTransport(handler))
    with pytest.raises(LLMUnavailableError) as exc_info:
        await provider.extract_document_fields(
            text="sample", user_currency="INR", user_locale="en-IN"
        )
    assert "ReadTimeout" in str(exc_info.value)
    assert FAKE_GROQ_KEY not in str(exc_info.value)


@pytest.mark.asyncio
async def test_groq_provider_missing_api_key_raises_unavailable() -> None:
    provider = GroqProvider(_make_settings(groq_api_key=""))
    with pytest.raises(LLMUnavailableError, match="not configured"):
        await provider.extract_document_fields(
            text="sample", user_currency="INR", user_locale="en-IN"
        )


def test_get_llm_provider_selection() -> None:
    groq = get_llm_provider(
        _make_settings(llm_provider="groq", groq_api_key=FAKE_GROQ_KEY)
    )
    assert isinstance(groq, GroqProvider)

    gemini = get_llm_provider(
        _make_settings(llm_provider="gemini", llm_api_key=FAKE_GEMINI_KEY)
    )
    assert isinstance(gemini, GeminiProvider)

    # Missing key for selected provider must NOT silently fall back to another provider
    unconfigured_groq = get_llm_provider(
        _make_settings(
            llm_provider="groq",
            groq_api_key="",
            llm_api_key=FAKE_GEMINI_KEY,
        )
    )
    assert isinstance(unconfigured_groq, UnconfiguredLLMProvider)

    unconfigured_gemini = get_llm_provider(
        _make_settings(
            llm_provider="gemini",
            llm_api_key="",
            groq_api_key=FAKE_GROQ_KEY,
        )
    )
    assert isinstance(unconfigured_gemini, UnconfiguredLLMProvider)

    unknown = get_llm_provider(_make_settings(llm_provider="unknown"))
    assert isinstance(unknown, UnconfiguredLLMProvider)


def test_build_extraction_prompts_includes_exact_schema_fields() -> None:
    from app.core.llm import ExtractionOutputSchema, build_extraction_prompts

    system_prompt, _ = build_extraction_prompts(
        text="Sample document",
        user_currency="INR",
        user_locale="en-IN",
    )
    for field_name in ExtractionOutputSchema.model_fields:
        assert field_name in system_prompt


@pytest.mark.asyncio
async def test_groq_provider_resume_extraction_mapping() -> None:
    payload = {
        "extracted": {
            "document_type": "education",
            "title": "Jane Doe - Software Engineer Resume",
            "vendor_name": "Example Institute of Technology",
            "document_date": None,
            "amount": None,
            "due_date": None,
            "summary": "M.Tech candidate with Python, FastAPI, and ML project experience.",
            "items": ["Python", "FastAPI", "M.Tech Computer Science"],
            "suggested_action": "none",
        },
        "confidence_scores": {
            "document_type": 0.95,
            "title": 0.92,
            "summary": 0.90,
        },
    }

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps(payload)}}]},
        )

    provider = GroqProvider(
        _make_settings(), transport=httpx.MockTransport(handler)
    )
    result = await provider.extract_document_fields(
        text="Jane Doe\nEducation: M.Tech\nSkills: Python, FastAPI",
        user_currency="INR",
        user_locale="en-IN",
    )
    assert result.extracted.document_type == "education"
    assert result.extracted.title == "Jane Doe - Software Engineer Resume"
    assert result.extracted.vendor_name == "Example Institute of Technology"
    assert result.extracted.amount is None
    assert result.extracted.due_date is None
    assert result.extracted.suggested_action == "none"
    assert "Python" in result.extracted.items


def test_parse_and_validate_llm_json_strips_null_empty_and_preserves_zero() -> None:
    from app.core.llm import parse_and_validate_llm_json

    raw = json.dumps(
        {
            "extracted": {
                "document_type": "education",
                "title": "Jane Doe Resume",
                "vendor_name": "",
                "amount": None,
                "due_date": None,
                "expiry_date": None,
                "summary": "Experienced engineer",
                "items": [],
                "suggested_action": "none",
            },
            "confidence_scores": {
                "title": 0.99,
                "vendor_name": 0.95,
                "amount": 1.0,
                "due_date": 1.0,
                "expiry_date": None,
                "summary": 0.0,
                "items": 0.85,
            },
        }
    )
    result = parse_and_validate_llm_json(
        raw_json_text=raw,
        provider="groq",
        model_name="llama-3.3-70b-versatile",
    )
    assert result.confidence_scores == {"title": 0.99, "summary": 0.0}
    assert str(result.overall_confidence) == "0.495"


@pytest.mark.asyncio
async def test_groq_provider_education_eligibility_mapping() -> None:
    payload = {
        "extracted": {
            "document_type": "education",
            "title": "Eligibility Criteria - Technical Batch 2026",
            "vendor_name": "Example University Placement Cell",
            "document_date": "2026-01-15",
            "expiry_date": "2026-06-30",
            "amount": None,
            "due_date": None,
            "summary": "Minimum CGPA 7.0 required; no active backlogs.",
            "items": ["CGPA >= 7.0", "No active backlogs"],
            "suggested_action": "none",
        },
        "confidence_scores": {
            "document_type": 0.96,
            "title": 0.94,
            "vendor_name": 0.88,
        },
    }

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps(payload)}}]},
        )

    provider = GroqProvider(
        _make_settings(), transport=httpx.MockTransport(handler)
    )
    result = await provider.extract_document_fields(
        text="Eligibility Criteria - Technical Batch 2026",
        user_currency="INR",
        user_locale="en-IN",
    )
    assert result.extracted.document_type == "education"
    assert result.extracted.title == "Eligibility Criteria - Technical Batch 2026"
    assert result.extracted.vendor_name == "Example University Placement Cell"
    assert result.extracted.amount is None
    assert result.extracted.due_date is None
    assert result.extracted.suggested_action == "none"


def test_parse_and_validate_detects_unknown_keys_and_filters_confidence(
    caplog: pytest.LogCaptureFixture,
) -> None:
    from decimal import Decimal

    from app.core.llm import parse_and_validate_llm_json


    raw = json.dumps(
        {
            "extracted": {
                "document_type": "education",
                "title": "Candidate Resume",
                "name": "Should Be Ignored",
                "work_experience": ["Company A"],
            },
            "confidence_scores": {
                "title": 0.9,
                "name": 0.5,
                "work_experience": 0.4,
            },
        }
    )
    with caplog.at_level("WARNING"):
        result = parse_and_validate_llm_json(
            raw_json_text=raw, provider="groq", model_name="test-model"
        )

    assert "unsupported keys" in caplog.text
    assert "name" in caplog.text
    assert "work_experience" in caplog.text
    assert "Should Be Ignored" not in caplog.text
    assert result.confidence_scores == {"title": 0.9}
    assert result.overall_confidence == Decimal("0.900")


def test_parse_and_validate_no_valid_confidence_scores_returns_none() -> None:
    from app.core.llm import parse_and_validate_llm_json


    raw = json.dumps(
        {
            "extracted": {"document_type": "other", "title": "Doc"},
            "confidence_scores": {"unknown_key": 0.85},
        }
    )
    result = parse_and_validate_llm_json(
        raw_json_text=raw, provider="groq", model_name="test-model"
    )
    assert result.confidence_scores == {}
    assert result.overall_confidence is None
