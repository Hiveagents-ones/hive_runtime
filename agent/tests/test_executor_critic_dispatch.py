"""Sidecar critic dispatch unit tests.

Lightweight tests for ``_is_critic_query`` + ``_handle_critic_query``
that mock ``_run_claude_code`` to avoid spawning real claude CLI.
"""
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest


def test_is_critic_query_true_with_marker():
    from agent_server.executor import _is_critic_query
    msg = MagicMock()
    msg.metadata = {"plan_critique_critic": "true"}
    assert _is_critic_query(msg) is True


def test_is_critic_query_false_without_marker():
    from agent_server.executor import _is_critic_query
    msg = MagicMock()
    msg.metadata = {"type": "peer_query"}
    assert _is_critic_query(msg) is False


def test_is_critic_query_false_when_message_none():
    from agent_server.executor import _is_critic_query
    assert _is_critic_query(None) is False


def test_is_critic_query_false_when_metadata_empty():
    from agent_server.executor import _is_critic_query
    msg = MagicMock()
    msg.metadata = None
    assert _is_critic_query(msg) is False


def test_critic_disallows_bash():
    from agent_server.executor import CRITIC_DISALLOWED_TOOLS

    assert "Bash" in CRITIC_DISALLOWED_TOOLS


@pytest.mark.asyncio
async def test_critic_handler_passes_reflection_mcp_allowlist():
    from agent_server.executor import HiveCoreAgentExecutor

    worker = HiveCoreAgentExecutor.__new__(HiveCoreAgentExecutor)
    worker.role = "critic"
    worker._run_claude_code = AsyncMock(return_value={
        "success": True,
        "output": "critique",
    })
    event_queue = SimpleNamespace(enqueue_event=AsyncMock())
    updater = SimpleNamespace(
        complete=AsyncMock(),
        failed=AsyncMock(),
    )
    task = SimpleNamespace(id="task-critic", context_id="ctx-critic")

    await worker._handle_critic_query("critic", event_queue, task, updater)

    kwargs = worker._run_claude_code.await_args.kwargs
    assert kwargs["allowed_mcp_servers"] == {"reflection"}
    assert kwargs["strict_mcp_config"] is True
