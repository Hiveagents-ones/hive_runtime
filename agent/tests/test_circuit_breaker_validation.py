"""Circuit breaker unit tests for validation-phase exemptions.

Covers the fix for UX/API validators being systematically SIGKILLed by
the loop detector: protocol-mandated repeated verification calls
(``mcp__playwright__browser_network_requests`` with constant args,
read-only ``curl -XGET`` against the same endpoint) must NOT be flagged
as loops during validation phases, while execution phases keep the full
guard.

Run: cd deploy/agent && python -m pytest tests/test_circuit_breaker_validation.py -v
"""
from claude_runner import (
    _detect_loop,
    _is_readonly_curl,
    _is_validation_phase,
)


def _win(name: str, desc: str, n: int) -> list[dict]:
    return [{"name": name, "desc": desc} for _ in range(n)]


# ── phase classification ─────────────────────────────────────────────

def test_is_validation_phase_recognizes_ux_api_acceptance():
    assert _is_validation_phase("ux-validation") is True
    assert _is_validation_phase("api-validation") is True
    assert _is_validation_phase("acceptance_ux") is True
    assert _is_validation_phase("acceptance-final") is True


def test_is_validation_phase_false_for_execution():
    assert _is_validation_phase("execute") is False
    assert _is_validation_phase("plan") is False
    assert _is_validation_phase("") is False


# ── read-only curl detection ─────────────────────────────────────────

def test_readonly_curl_default_get():
    assert _is_readonly_curl("curl http://localhost:8000/api/x") is True


def test_readonly_curl_explicit_get():
    assert _is_readonly_curl("curl -X GET http://localhost:8000/api/x") is True


def test_readonly_curl_post_is_not_readonly():
    assert _is_readonly_curl(
        "curl -X POST http://localhost:8000/api/x") is False


def test_readonly_curl_non_curl():
    assert _is_readonly_curl("git push origin main") is False


# ── network_requests: exempt in validation, killed in execution ──────

def test_network_requests_not_killed_in_ux_validation():
    win = _win(
        "mcp__playwright__browser_network_requests",
        "include_all=False", 6,
    )
    severity, _ = _detect_loop(win, phase="ux-validation")
    assert severity == ""


def test_network_requests_killed_in_execution_phase():
    # Same repeated tool in an execution phase still trips the breaker
    # (network_requests is not in the base benign set).
    win = _win(
        "mcp__playwright__browser_network_requests",
        "include_all=False", 6,
    )
    severity, reason = _detect_loop(win, phase="execute")
    assert severity == "kill"
    assert "repeated" in reason


# ── read-only curl: exempt in api-validation, killed in execution ────

def test_readonly_curl_get_not_killed_in_api_validation():
    win = _win("Bash", "curl -XGET http://localhost:8000/api/health", 6)
    severity, _ = _detect_loop(win, phase="api-validation")
    assert severity == ""


def test_curl_post_still_killed_in_api_validation():
    # Mutating requests are NOT exempt even in validation — a genuine
    # POST loop is still a loop.
    win = _win("Bash", "curl -XPOST http://localhost:8000/api/create", 6)
    severity, reason = _detect_loop(win, phase="api-validation")
    assert severity == "kill"


def test_readonly_curl_get_killed_in_execution_phase():
    win = _win("Bash", "curl -XGET http://localhost:8000/api/health", 6)
    severity, _ = _detect_loop(win, phase="execute")
    assert severity == "kill"


# ── genuine loop still caught in validation phase ────────────────────

def test_non_verify_tool_loop_still_killed_in_validation():
    # A non-verification tool repeated in a validation phase is still a
    # loop — the exemption is scoped to verification tools only.
    win = _win("SomeTool", "doing the same thing", 6)
    severity, _ = _detect_loop(win, phase="ux-validation")
    assert severity == "kill"
