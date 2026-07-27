"""Taskboard upserts must not erase an unresolved runtime user gate."""
from __future__ import annotations

import hashlib
from types import SimpleNamespace

import pytest


@pytest.mark.asyncio
async def test_repush_preserves_blocked_runtime_gate_identity_and_owner():
    """A stale reconnect payload cannot turn task-1 back into pending."""
    from agent_server import taskboard_routes as routes
    from hivecore_core.ones.task_board import (
        AgentTaskBoard,
        TaskItem,
        TaskItemStatus,
    )

    question = "是否允许继续修改公告？"
    digest = hashlib.sha256(question.encode("utf-8")).hexdigest()
    board = AgentTaskBoard(agent_id="agent-a", agent_name="Agent A")
    task_one = TaskItem(
        task_id="task-1",
        description="修改公告",
        status=TaskItemStatus.BLOCKED,
        metadata={
            "user_gate_question": question,
            "user_gate_request_id": "runtime-1",
            "user_gate_question_digest": digest,
            "execution_round_id": "round-1",
        },
    )
    board.add_task(task_one)
    board.add_task(TaskItem(task_id="task-2", description="后续任务"))
    board.current_task_id = "task-1"
    board.status = "blocked"
    routes.set_board(board)

    await routes.add_tasks(routes.AddTasksRequest(tasks=[
        routes.TaskItemSchema(
            task_id="task-1",
            description="修改公告",
            status="pending",
            metadata={},
        ),
    ]))

    preserved = board.tasks["task-1"]
    assert preserved.status == TaskItemStatus.BLOCKED
    assert preserved.metadata["user_gate_request_id"] == "runtime-1"
    assert preserved.metadata["user_gate_question_digest"] == digest
    assert preserved.metadata["execution_round_id"] == "round-1"
    assert board.current_task_id == "task-1"
    assert board.status == "blocked"


@pytest.mark.asyncio
async def test_executor_does_not_start_task_two_while_runtime_gate_is_blocked():
    """The preserved blocked gate remains a hard board execution barrier."""
    from agent_server.executor import HiveCoreAgentExecutor
    from agent_server import taskboard_routes as routes
    from hivecore_core.ones.task_board import (
        AgentTaskBoard,
        TaskItem,
        TaskItemStatus,
    )

    board = AgentTaskBoard(agent_id="agent-a", agent_name="Agent A")
    board.add_task(TaskItem(
        task_id="task-1",
        description="等待确认",
        status=TaskItemStatus.BLOCKED,
        metadata={"user_gate_request_id": "runtime-1"},
    ))
    board.add_task(TaskItem(task_id="task-2", description="不得提前执行"))
    board.current_task_id = "task-1"
    board.status = "blocked"
    routes.set_board(board)
    await routes.add_tasks(routes.AddTasksRequest(tasks=[
        routes.TaskItemSchema(
            task_id="task-1",
            description="等待确认",
            status="pending",
            metadata={},
        ),
    ]))
    started = []
    original_start = board.start_task

    def _record_start(task_id):
        started.append(task_id)
        return original_start(task_id)

    board.start_task = _record_start
    worker = HiveCoreAgentExecutor.__new__(HiveCoreAgentExecutor)
    worker.board = board
    worker.role = "frontend"

    class _StopBoard(Exception):
        pass

    async def _stop_wait(*, timeout):
        assert timeout == 30
        raise _StopBoard

    class _Queue:
        async def enqueue_event(self, _event):
            return None

    worker._wait_for_wake = _stop_wait
    with pytest.raises(_StopBoard):
        await worker._execute_board(
            _Queue(), SimpleNamespace(id="session", context_id="ctx"),
            None, "",
        )

    assert started == []
