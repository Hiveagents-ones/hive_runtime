"""Claude launches must not overlap the optional runtime upgrade."""

import asyncio
import threading
from types import SimpleNamespace

import pytest

from agent_server import executor as executor_module
from agent_server.executor import HiveCoreAgentExecutor


def _worker() -> HiveCoreAgentExecutor:
    worker = HiveCoreAgentExecutor.__new__(HiveCoreAgentExecutor)
    worker.role = "frontend-agent"
    worker.working_dir = "/workspace"
    worker.model = ""
    worker.max_turns = 1
    return worker


def _result():
    return SimpleNamespace(
        success=True,
        usage={},
        return_code=0,
        turn_count=1,
        tool_count=0,
        elapsed=0.01,
        loop_detected=False,
        loop_reason="",
        text="ok",
        timed_out=False,
        idle_timeout=False,
    )


@pytest.mark.asyncio
async def test_claude_waits_until_optional_prewarm_is_terminal(
    monkeypatch,
):
    wait_entered = threading.Event()
    release = threading.Event()
    runner_called = asyncio.Event()

    def wait_for_prewarm(timeout):
        wait_entered.set()
        return release.wait(timeout)

    class FakeRunner:
        def _build_mcp_config(
            self,
            phase,
            extra_mcp="",
            shared_dir="/workspace/shared",
        ):
            return '{"mcpServers": {}}'

        async def run(self, *_args, **_kwargs):
            runner_called.set()
            return _result()

    monkeypatch.setattr(
        executor_module,
        "wait_optional_runtime_prewarm",
        wait_for_prewarm,
        raising=False,
    )
    monkeypatch.setattr("claude_runner.ClaudeRunner", FakeRunner)
    monkeypatch.setenv("OPTIONAL_RUNTIME_PREWARM_WAIT_TIMEOUT", "1")

    task = asyncio.create_task(_worker()._run_claude_code(
        "work",
        SimpleNamespace(enqueue_event=None),
        SimpleNamespace(id="task", context_id="context"),
        raw_prompt=True,
    ))
    assert await asyncio.to_thread(wait_entered.wait, 0.2)
    assert not runner_called.is_set()

    release.set()
    result = await asyncio.wait_for(task, timeout=1)

    assert result["success"] is True
    assert runner_called.is_set()


@pytest.mark.asyncio
async def test_claude_prewarm_wait_timeout_fails_closed(monkeypatch):
    runner_called = False

    def wait_for_prewarm(_timeout):
        return False

    class FakeRunner:
        def _build_mcp_config(
            self,
            phase,
            extra_mcp="",
            shared_dir="/workspace/shared",
        ):
            return '{"mcpServers": {}}'

        async def run(self, *_args, **_kwargs):
            nonlocal runner_called
            runner_called = True
            return _result()

    monkeypatch.setattr(
        executor_module,
        "wait_optional_runtime_prewarm",
        wait_for_prewarm,
        raising=False,
    )
    monkeypatch.setattr("claude_runner.ClaudeRunner", FakeRunner)
    monkeypatch.setenv("OPTIONAL_RUNTIME_PREWARM_WAIT_TIMEOUT", "0.01")

    result = await _worker()._run_claude_code(
        "work",
        SimpleNamespace(enqueue_event=None),
        SimpleNamespace(id="task", context_id="context"),
        raw_prompt=True,
    )

    assert result["success"] is False
    assert result["error_type"] == "runtime_prewarm_timeout"
    assert runner_called is False
