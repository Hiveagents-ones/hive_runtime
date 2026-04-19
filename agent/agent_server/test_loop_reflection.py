"""Unit tests for v106 T2 circuit-breaker reflection helper."""

from .executor import _build_loop_reflection_prompt


def test_curl_loop_triggers_svc_logs_hint():
    p = _build_loop_reflection_prompt(
        "repeated 4x: curl -XGET http://localhost:8080/api/points",
        "implement /api/points endpoint",
    )
    assert "svc-logs" in p
    assert "svc-status" in p
    assert "不许跳过前 3 步" in p


def test_http_loop_triggers_svc_logs_hint():
    p = _build_loop_reflection_prompt(
        "repeated 3x: wget http://backend:3000/health",
        "verify backend health",
    )
    assert "svc-logs" in p


def test_fetch_call_triggers_svc_logs_hint():
    p = _build_loop_reflection_prompt(
        "repeated 3x: fetch /api/users",
        "frontend user list",
    )
    assert "svc-logs" in p


def test_non_curl_loop_uses_generic_hint():
    p = _build_loop_reflection_prompt(
        "repeated 5x: ls /workspace/frontend",
        "verify workspace layout",
    )
    assert "svc-logs" not in p
    assert "采用完全不同的方法" in p


def test_prompt_includes_original_description():
    p = _build_loop_reflection_prompt(
        "repeated 4x: curl http://localhost/x",
        "ORIGINAL_DESC_MARKER",
    )
    assert "ORIGINAL_DESC_MARKER" in p
    assert "原始任务" in p


def test_prompt_includes_loop_detail():
    p = _build_loop_reflection_prompt(
        "repeated 4x: npm run build",
        "build backend",
    )
    assert "repeated 4x: npm run build" in p


def test_empty_loop_detail_safe():
    p = _build_loop_reflection_prompt("", "task X")
    assert "原始任务" in p
    assert "task X" in p
