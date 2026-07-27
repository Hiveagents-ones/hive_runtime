"""Deterministic user-gate preflight tests for board workers."""
from unittest.mock import AsyncMock

import pytest


def _board_with_task(*, approved: bool = False):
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
    board.add_task(task)
    board.start_task(task.task_id)
    return board, task


@pytest.mark.asyncio
async def test_board_preflight_resolves_before_marking_approved(monkeypatch):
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

    assert answer == "yes"
    resolver.assert_awaited_once_with("是否采用七夕限定文案？", "前端工程师")
    assert task.metadata["user_gate_preflight_approved"] == "true"


@pytest.mark.asyncio
async def test_board_preflight_rejection_never_marks_approved(monkeypatch):
    from agent_server import executor as executor_module

    board, task = _board_with_task()
    monkeypatch.setattr(
        executor_module,
        "_resolve_board_confirmation",
        AsyncMock(return_value="no"),
    )
    worker = executor_module.HiveCoreAgentExecutor.__new__(
        executor_module.HiveCoreAgentExecutor,
    )
    worker.board = board
    worker.role = "前端工程师"

    assert await worker._ensure_user_gate_preflight(task) == "no"
    assert "user_gate_preflight_approved" not in task.metadata


@pytest.mark.asyncio
async def test_board_preflight_is_once_per_board(monkeypatch):
    from agent_server import executor as executor_module
    from hivecore_core.ones.task_board import TaskItem

    board, _ = _board_with_task(approved=True)
    second = TaskItem(
        task_id="task-2",
        description="继续修改",
        metadata={
            "user_gate_preflight_required": "true",
            "user_gate_preflight_question": "是否采用七夕限定文案？",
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
