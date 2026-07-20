"""Sidecar subtask completion-gate executor tests.

Covers the mechanism layer added to ``HiveCoreAgentExecutor``:
- ``_run_completion_gate`` executes a shell command in the working dir
  and maps exit code → pass/fail, capturing an output tail, with a
  timeout that counts as failure.
- ``_build_gate_retry_prompt`` injects the gate output into a fix
  prompt that preserves the original task description.

The gate content itself (curl / import smoke) lives in the backend
role templates; here we only test the framework-level executor
behaviour, using trivial shell scripts as stand-in gates.
"""
import asyncio
import types

import pytest

from agent_server.executor import (
    HiveCoreAgentExecutor,
    _build_gate_retry_prompt,
)


def _make_executor(tmp_path) -> HiveCoreAgentExecutor:
    # Bypass __init__ (which touches env / symlinks / project memory);
    # we only exercise _run_completion_gate which needs role +
    # working_dir. This keeps the test hermetic.
    ex = HiveCoreAgentExecutor.__new__(HiveCoreAgentExecutor)
    ex.role = "backend"
    ex.working_dir = str(tmp_path)
    return ex


def test_gate_passes_on_zero_exit(tmp_path):
    ex = _make_executor(tmp_path)
    passed, tail = asyncio.run(
        ex._run_completion_gate("echo hello; exit 0")
    )
    assert passed is True
    assert "hello" in tail


def test_gate_fails_on_nonzero_exit(tmp_path):
    ex = _make_executor(tmp_path)
    passed, tail = asyncio.run(
        ex._run_completion_gate("echo boom >&2; exit 1")
    )
    assert passed is False
    # stderr is merged into the captured tail (STDOUT redirect).
    assert "boom" in tail


def test_gate_runs_in_working_dir(tmp_path):
    (tmp_path / "marker.txt").write_text("x")
    ex = _make_executor(tmp_path)
    passed, tail = asyncio.run(
        ex._run_completion_gate("test -f marker.txt && echo found")
    )
    assert passed is True
    assert "found" in tail


def test_gate_tail_is_truncated(tmp_path):
    ex = _make_executor(tmp_path)
    # Emit far more than 2000 chars; tail must be capped.
    passed, tail = asyncio.run(
        ex._run_completion_gate("for i in $(seq 1 5000); do echo LINE$i; done; exit 0")
    )
    assert passed is True
    assert len(tail) <= 2000


def test_gate_timeout_counts_as_failure(tmp_path, monkeypatch):
    ex = _make_executor(tmp_path)

    # Patch wait_for to raise TimeoutError immediately so the 120s
    # sleep isn't actually incurred. The proc is real but short.
    real_wait_for = asyncio.wait_for

    async def _fake_wait_for(coro, timeout):
        # Close the underlying coroutine to avoid 'never awaited' warnings.
        if asyncio.iscoroutine(coro):
            coro.close()
        raise asyncio.TimeoutError

    monkeypatch.setattr(asyncio, "wait_for", _fake_wait_for)
    try:
        passed, tail = asyncio.run(
            ex._run_completion_gate("sleep 0.01; exit 0")
        )
    finally:
        monkeypatch.setattr(asyncio, "wait_for", real_wait_for)
    assert passed is False
    assert "TIMEOUT" in tail


def test_gate_launch_error_returns_failure(tmp_path, monkeypatch):
    ex = _make_executor(tmp_path)

    async def _boom(*a, **k):
        raise OSError("no bash")

    monkeypatch.setattr(
        asyncio, "create_subprocess_exec", _boom,
    )
    passed, tail = asyncio.run(ex._run_completion_gate("echo hi"))
    assert passed is False
    assert "launch error" in tail


def test_retry_prompt_preserves_original_and_injects_tail():
    prompt = _build_gate_retry_prompt(
        "COMPLETION-GATE FAILED: route not registered /api/points",
        "实现积分接口 /api/points",
    )
    assert "route not registered /api/points" in prompt
    assert "实现积分接口 /api/points" in prompt
    assert "完成门" in prompt
