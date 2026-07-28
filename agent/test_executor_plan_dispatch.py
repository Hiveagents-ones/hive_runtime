"""Sidecar plan-only dispatch unit tests (v154).

Lightweight tests for ``_is_plan_query`` mirroring the critic dispatch
test pattern. Validates that plan-only synthetic tasks are recognised
by their ``metadata.plan_critique_plan_only == "true"`` marker so
``execute()`` can route them to ``_handle_plan_query`` instead of the
default board handler.

Background: before v154, plan-only synthetic tasks fell through to
the board handler which ran setup/verify/deliver with write tools
enabled. The planner LLM frequently chose ``empty_plan`` because the
board context conflicted with the ``[PLAN_CRITIQUE_REQUIRED]``
describe-only contract. Fix: dedicated handler with read-only locks
(mirrors critic).
"""
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest


def test_is_plan_query_true_with_marker():
    from agent_server.executor import _is_plan_query
    msg = MagicMock()
    msg.metadata = {"plan_critique_plan_only": "true"}
    assert _is_plan_query(msg) is True


def test_is_plan_query_false_without_marker():
    from agent_server.executor import _is_plan_query
    msg = MagicMock()
    msg.metadata = {"type": "peer_query"}
    assert _is_plan_query(msg) is False


def test_is_plan_query_false_for_critic_marker():
    """Plan and critic markers are mutually exclusive — make sure
    a critic-tagged message is not misrouted to the plan handler.
    """
    from agent_server.executor import _is_plan_query
    msg = MagicMock()
    msg.metadata = {"plan_critique_critic": "true"}
    assert _is_plan_query(msg) is False


def test_is_plan_query_false_when_message_none():
    from agent_server.executor import _is_plan_query
    assert _is_plan_query(None) is False


def test_is_plan_query_false_when_metadata_empty():
    from agent_server.executor import _is_plan_query
    msg = MagicMock()
    msg.metadata = None
    assert _is_plan_query(msg) is False


def test_is_plan_query_distinct_from_critic_query():
    """Same metadata should not match both — they must be exclusive.

    A message tagged as plan-only is plan-only, never critic; and vice
    versa. This guards against future refactors that accidentally
    collapse the two markers.
    """
    from agent_server.executor import _is_plan_query, _is_critic_query
    plan_msg = MagicMock()
    plan_msg.metadata = {"plan_critique_plan_only": "true"}
    assert _is_plan_query(plan_msg) is True
    assert _is_critic_query(plan_msg) is False

    critic_msg = MagicMock()
    critic_msg.metadata = {"plan_critique_critic": "true"}
    assert _is_critic_query(critic_msg) is True
    assert _is_plan_query(critic_msg) is False


def test_plan_disallows_confirmation_tools():
    """Read-only planners describe the gate; only workers may open it."""
    from agent_server.executor import PLAN_DISALLOWED_TOOLS

    assert "Bash" in PLAN_DISALLOWED_TOOLS
    assert "request_confirmation" in PLAN_DISALLOWED_TOOLS
    assert "mcp__user-gate__request_confirmation" in PLAN_DISALLOWED_TOOLS


def test_plan_mcp_config_allows_reflection_only():
    """Planner isolation must drop every non-reflection MCP server."""
    from agent_server import executor as executor_module

    config = json.dumps({
        "mcpServers": {
            "reflection": {"command": "reflection"},
            "user-gate": {"command": "user-gate"},
            "playwright": {"command": "playwright"},
            "dynamic-tool": {"command": "dynamic-tool"},
        },
    })
    allow_only = getattr(executor_module, "_allow_mcp_servers", None)

    assert allow_only is not None
    filtered = json.loads(allow_only(config, {"reflection"}))

    assert set(filtered["mcpServers"]) == {"reflection"}


@pytest.mark.asyncio
async def test_plan_handler_passes_reflection_mcp_allowlist():
    from agent_server.executor import HiveCoreAgentExecutor

    worker = HiveCoreAgentExecutor.__new__(HiveCoreAgentExecutor)
    worker.role = "planner"
    worker._run_claude_code = AsyncMock(return_value={
        "success": True,
        "output": "plan",
    })
    event_queue = SimpleNamespace(enqueue_event=AsyncMock())
    updater = SimpleNamespace(
        complete=AsyncMock(),
        failed=AsyncMock(),
    )
    task = SimpleNamespace(id="task-plan", context_id="ctx-plan")

    await worker._handle_plan_query("plan", event_queue, task, updater)

    kwargs = worker._run_claude_code.await_args.kwargs
    assert kwargs["allowed_mcp_servers"] == {"reflection"}
    assert kwargs["strict_mcp_config"] is True
