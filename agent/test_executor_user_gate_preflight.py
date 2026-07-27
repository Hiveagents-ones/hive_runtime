"""Deterministic user-gate preflight tests for board workers."""
from unittest.mock import AsyncMock
import hashlib

import pytest


def _board_with_task(*, approved: bool = False, token: dict | None = None):
    from hivecore_core.ones.task_board import AgentTaskBoard, TaskItem

    board = AgentTaskBoard(agent_id="agent-1", agent_name="Agent 1")
    task = TaskItem(
        task_id="task-1",
        description="修改公告条",
        metadata={
            "user_gate_preflight_required": "true",
            "user_gate_preflight_question": "是否采用七夕限定文案？",
        },
    )
    if approved:
        task.metadata["user_gate_preflight_approved"] = "true"
    if token:
        task.metadata.update(token)
    board.add_task(task)
    board.start_task(task.task_id)
    return board, task


@pytest.mark.asyncio
async def test_board_preflight_rejects_missing_orchestrator_token(monkeypatch):
    from agent_server import executor as executor_module

    board, task = _board_with_task()
    resolver = AsyncMock(return_value="yes")
    monkeypatch.setattr(
        executor_module, "_resolve_board_confirmation", resolver,
    )

    worker = executor_module.HiveCoreAgentExecutor.__new__(
        executor_module.HiveCoreAgentExecutor,
    )
    worker.board = board
    worker.role = "前端工程师"

    answer = await worker._ensure_user_gate_preflight(task)

    assert answer.startswith("error:")
    resolver.assert_not_awaited()


@pytest.mark.asyncio
async def test_board_preflight_rejects_naked_or_stale_approval(monkeypatch):
    from agent_server import executor as executor_module

    board, task = _board_with_task(approved=True)
    resolver = AsyncMock(return_value="no")
    monkeypatch.setattr(
        executor_module,
        "_resolve_board_confirmation",
        resolver,
    )
    worker = executor_module.HiveCoreAgentExecutor.__new__(
        executor_module.HiveCoreAgentExecutor,
    )
    worker.board = board
    worker.role = "前端工程师"

    assert (await worker._ensure_user_gate_preflight(task)).startswith("error:")
    resolver.assert_not_awaited()


@pytest.mark.asyncio
async def test_board_preflight_accepts_only_matching_round_bound_token(monkeypatch):
    from agent_server import executor as executor_module
    from hivecore_core.ones.task_board import TaskItem

    monkeypatch.setenv("EXECUTION_ROUND_ID", "round-a")

    token = {
        "execution_round_id": "round-a",
        "user_gate_preflight_request_id": "req-a",
        "user_gate_preflight_question_digest": hashlib.sha256(
            "是否采用七夕限定文案？".encode("utf-8")
        ).hexdigest(),
        "user_gate_preflight_approved": "true",
    }
    board, _ = _board_with_task(approved=True, token=token)
    second = TaskItem(
        task_id="task-2",
        description="继续修改",
        metadata={
            "user_gate_preflight_required": "true",
            "user_gate_preflight_question": "是否采用七夕限定文案？",
            **token,
        },
    )
    board.add_task(second)
    board.start_task(second.task_id)
    resolver = AsyncMock(return_value="yes")
    monkeypatch.setattr(
        executor_module, "_resolve_board_confirmation", resolver,
    )
    worker = executor_module.HiveCoreAgentExecutor.__new__(
        executor_module.HiveCoreAgentExecutor,
    )
    worker.board = board
    worker.role = "前端工程师"

    assert await worker._ensure_user_gate_preflight(second) == "yes"
    resolver.assert_not_awaited()


@pytest.mark.asyncio
async def test_board_preflight_rejects_token_when_round_environment_is_missing(
    monkeypatch,
):
    from agent_server import executor as executor_module

    monkeypatch.delenv("EXECUTION_ROUND_ID", raising=False)
    digest = hashlib.sha256("是否采用七夕限定文案？".encode("utf-8")).hexdigest()
    board, task = _board_with_task(approved=True, token={
        "execution_round_id": "round-a",
        "user_gate_preflight_request_id": "req-a",
        "user_gate_preflight_question_digest": digest,
        "user_gate_preflight_approved": "true",
    })
    worker = executor_module.HiveCoreAgentExecutor.__new__(
        executor_module.HiveCoreAgentExecutor,
    )
    worker.board = board
    worker.role = "前端工程师"
    assert (await worker._ensure_user_gate_preflight(task)).startswith("error:")


@pytest.mark.asyncio
async def test_duplicate_board_execute_joins_existing_session(monkeypatch):
    from agent_server import executor as executor_module

    worker = executor_module.HiveCoreAgentExecutor.__new__(
        executor_module.HiveCoreAgentExecutor,
    )
    worker._board_execution_lock = __import__("asyncio").Lock()
    worker.role = "前端工程师"
    from types import SimpleNamespace
    worker.board = SimpleNamespace(status="completed")
    entered = __import__("asyncio").Event()
    release = __import__("asyncio").Event()
    calls = []

    async def execute_once(*_args):
        calls.append(True)
        entered.set()
        await release.wait()
        return {"success": True}

    monkeypatch.setattr(worker, "_execute_board", execute_once)
    import asyncio
    joiner_updates = []

    class _JoinerUpdater:
        async def complete(self, _message):
            joiner_updates.append("complete")

        async def failed(self, _message):
            joiner_updates.append("failed")

    first = asyncio.create_task(
        worker._join_or_start_board_session(None, None, None, ""),
    )
    await entered.wait()
    second = asyncio.create_task(
        worker._join_or_start_board_session(
            None, SimpleNamespace(id="join", context_id="ctx"),
            _JoinerUpdater(), "",
        ),
    )
    await asyncio.sleep(0)
    assert calls == [True]
    release.set()
    assert await first == {"success": True}
    assert await second == {"success": True}
    assert calls == [True]
    assert joiner_updates == ["complete"]
