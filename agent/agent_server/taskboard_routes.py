# -*- coding: utf-8 -*-
"""TaskBoard REST endpoints for the Agent Server.

Provides HTTP endpoints so the orchestrator can manage the agent's task board
externally — adding tasks, querying status, updating progress, and inserting
new tasks mid-execution (e.g. when requirements change).

All endpoints operate on a shared :class:`AgentTaskBoard` instance that the
executor also reads from, enabling board-driven execution.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from hivecore_core.ones.task_board import (
    AgentTaskBoard,
    TaskItem,
    TaskItemStatus,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/taskboard", tags=["taskboard"])

# Will be set by main.py when mounting the router
_board: AgentTaskBoard | None = None

# Shared wake signal — set whenever a task becomes PENDING (unblocked,
# inserted, or added).  The executor's board loop awaits this event
# instead of polling with sleep, giving zero-latency wake-up.
_wake_event: asyncio.Event | None = None


def set_board(board: AgentTaskBoard) -> None:
    """Bind the shared AgentTaskBoard instance to the router."""
    global _board
    _board = board


def set_wake_event(event: asyncio.Event) -> None:
    """Bind the shared wake event for the board loop."""
    global _wake_event
    _wake_event = event


def get_wake_event() -> asyncio.Event | None:
    """Return the wake event (used by executor to await)."""
    return _wake_event


def _notify_wake() -> None:
    """Signal the board loop that new work may be available."""
    if _wake_event is not None:
        _wake_event.set()


def _get_board() -> AgentTaskBoard:
    """Get the bound board or raise 503."""
    if _board is None:
        raise HTTPException(503, "TaskBoard not initialised")
    return _board


# ---------------------------------------------------------------------------
# Pydantic schemas
# ---------------------------------------------------------------------------

class TaskItemSchema(BaseModel):
    """Serialised representation of a TaskItem."""

    task_id: str
    description: str
    status: str = "pending"
    assigned_to: str | None = None
    parent_task_id: str | None = None
    output: str | None = None
    error: str | None = None
    metadata: dict[str, str] = Field(default_factory=dict)

    @classmethod
    def from_dataclass(cls, item: TaskItem) -> "TaskItemSchema":
        """Convert a TaskItem dataclass to Pydantic schema."""
        return cls(
            task_id=item.task_id,
            description=item.description,
            status=item.status.value,
            assigned_to=item.assigned_to,
            parent_task_id=item.parent_task_id,
            output=item.output,
            error=item.error,
            metadata=item.metadata,
        )


class TaskBoardResponse(BaseModel):
    """Full board state returned by GET /taskboard."""

    agent_id: str
    agent_name: str
    role: str
    status: str
    current_task_id: str | None
    tasks: list[TaskItemSchema]
    completion_rate: float


class AddTasksRequest(BaseModel):
    """Request body for POST /taskboard/tasks."""

    tasks: list[TaskItemSchema]


class UpdateTaskRequest(BaseModel):
    """Request body for PATCH /taskboard/tasks/{task_id}.

    Only the provided fields are applied.
    """

    status: str | None = None
    output: str | None = None
    error: str | None = None
    metadata: dict[str, str] | None = None


class InsertTasksRequest(BaseModel):
    """Request body for POST /taskboard/tasks/insert.

    Inserts new tasks after ``after_task_id``. If ``after_task_id`` is null
    the tasks are appended at the end.
    """

    after_task_id: str | None = None
    tasks: list[TaskItemSchema]


class InsertTasksResponse(BaseModel):
    """Response for POST /taskboard/tasks/insert."""

    inserted: int
    task_ids: list[str]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

_STATUS_MAP: dict[str, TaskItemStatus] = {s.value: s for s in TaskItemStatus}


def _schema_to_task_item(schema: TaskItemSchema) -> TaskItem:
    """Convert Pydantic schema to TaskItem dataclass."""
    return TaskItem(
        task_id=schema.task_id,
        description=schema.description,
        status=_STATUS_MAP.get(schema.status, TaskItemStatus.PENDING),
        assigned_to=schema.assigned_to,
        parent_task_id=schema.parent_task_id,
        output=schema.output,
        error=schema.error,
        metadata=schema.metadata,
    )


def _board_response(board: AgentTaskBoard) -> TaskBoardResponse:
    """Snapshot the board into a response model."""
    return TaskBoardResponse(
        agent_id=board.agent_id,
        agent_name=board.agent_name,
        role=board.role,
        status=board.status,
        current_task_id=board.current_task_id,
        tasks=[TaskItemSchema.from_dataclass(t) for t in board.tasks.values()],
        completion_rate=board.completion_rate(),
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("", response_model=TaskBoardResponse)
async def get_taskboard():
    """Return the full board state."""
    return _board_response(_get_board())


@router.post("/tasks", response_model=TaskBoardResponse)
async def add_tasks(req: AddTasksRequest):
    """Add one or more tasks to the board.

    If a task_id already exists, it is replaced (upsert semantics) so that
    fix rounds can reuse requirement-based task IDs without conflicts.
    """
    board = _get_board()
    for schema in req.tasks:
        item = _schema_to_task_item(schema)
        if schema.task_id in board.tasks:
            existing = board.tasks[schema.task_id]
            existing_meta = existing.metadata or {}
            if (
                existing.status == TaskItemStatus.BLOCKED
                and existing_meta.get("user_gate_request_id")
                and "user_gate_reply" not in existing_meta
            ):
                # Reconnect re-pushes originate from the original dispatch
                # cache and therefore do not carry runtime gate metadata.
                # Replacing this item would erase its request identity and
                # make the active board session run task-2 or mint a second
                # confirmation.  The blocked task is the source of truth
                # until its matching reply wakes it.
                logger.info(
                    "Preserving unresolved user-gate task %s during repush",
                    item.task_id,
                )
                continue
            logger.info(
                "Replacing existing task %s (was %s)",
                item.task_id, existing.status.value,
            )
            board.tasks[schema.task_id] = item
            board._persist()  # v117-B1: direct mutation bypasses add_task
        else:
            board.add_task(item)
        logger.info("Added task %s: %s", item.task_id, item.description[:80])

    _notify_wake()
    return _board_response(board)


@router.delete("/tasks", response_model=TaskBoardResponse)
async def clear_completed_tasks():
    """Remove all completed/failed/cancelled tasks from the board.

    Called by the orchestrator before pushing new fix-round tasks so that
    stale entries from previous rounds do not cause ID conflicts or confuse
    the board execution loop.
    """
    board = _get_board()
    removable = [
        tid for tid, t in board.tasks.items()
        if t.status in (
            TaskItemStatus.COMPLETED,
            TaskItemStatus.FAILED,
            TaskItemStatus.CANCELLED,
        )
    ]
    for tid in removable:
        del board.tasks[tid]
    if board.current_task_id in removable:
        board.current_task_id = None
    if removable:
        board._persist()  # v117-B1: direct deletion bypasses mutation methods
    logger.info("Cleared %d completed/failed tasks from board", len(removable))
    return _board_response(board)


@router.get("/tasks/{task_id:path}", response_model=TaskItemSchema)
async def get_task(task_id: str):
    """Fetch a single task by id (v119.15).

    Orchestrator's v126 plan-critique poll loop calls this to retrieve
    critic verdict once written.  Must be defined BEFORE the PATCH
    route so FastAPI doesn't treat GET as a method mismatch on the
    path parameter (round 164 hit 405 loops because GET was missing).
    """
    board = _get_board()
    item = board.tasks.get(task_id)
    if item is None:
        # Task not found — return 404 so the poll loop can detect
        # genuine absence (vs 405 method-mismatch which forever
        # blocks v126 T7 verdict retrieval).
        raise HTTPException(status_code=404, detail=f"Task not found: {task_id}")
    return TaskItemSchema.from_dataclass(item)


@router.patch("/tasks/{task_id:path}", response_model=TaskItemSchema)
async def update_task(task_id: str, req: UpdateTaskRequest):
    """Update a single task's status or output.

    Valid status transitions:
        pending → in_progress
        in_progress → completed | failed | blocked
        blocked → in_progress | pending
    """
    board = _get_board()
    if task_id not in board.tasks:
        # Task may have been completed and cleared between rounds,
        # or the agent already executed it before the orchestrator's
        # unblock arrived.  Return a synthetic completed item so the
        # caller treats this as a no-op success (idempotent).
        logger.info("PATCH task %s: not found, returning synthetic OK", task_id)
        return TaskItemSchema(
            task_id=task_id,
            description="(completed — task already executed)",
            status="completed",
        )

    item = board.tasks[task_id]

    if req.status is not None:
        new_status = _STATUS_MAP.get(req.status)
        if new_status is None:
            raise HTTPException(
                400, f"Invalid status: {req.status}. "
                f"Valid: {list(_STATUS_MAP.keys())}"
            )

        if new_status == TaskItemStatus.IN_PROGRESS:
            board.start_task(task_id)
        elif new_status == TaskItemStatus.COMPLETED:
            board.complete_task(task_id, output=req.output)
        elif new_status == TaskItemStatus.FAILED:
            board.fail_task(task_id, error=req.error)
        elif new_status == TaskItemStatus.BLOCKED:
            item.block(reason=req.error)
            if board.current_task_id == task_id:
                board.status = "blocked"
        elif new_status == TaskItemStatus.CANCELLED:
            item.cancel()
        elif new_status == TaskItemStatus.PENDING:
            item.status = TaskItemStatus.PENDING
            item.updated_at = datetime.now(timezone.utc)
    else:
        # Only output/error/metadata updates
        if req.output is not None:
            item.output = req.output
        if req.error is not None:
            item.error = req.error
        item.updated_at = datetime.now(timezone.utc)

    if req.metadata is not None:
        item.metadata.update(req.metadata)

    # Wake the board loop if a task became actionable
    if req.status in ("pending", "in_progress"):
        _notify_wake()

    board._persist()  # v117-B1: ensure disk snapshot after direct mutations
    return TaskItemSchema.from_dataclass(item)


@router.post("/tasks/insert", response_model=InsertTasksResponse)
async def insert_tasks(req: InsertTasksRequest):
    """Insert new tasks after a specific task.

    Used when requirements change mid-execution. New tasks are inserted
    into the ordered task dict after ``after_task_id``. If ``after_task_id``
    is null or not found, tasks are appended at the end.

    Preserves existing task ordering so the agent picks up new work in
    the correct sequence.
    """
    board = _get_board()

    # Rebuild ordered task dict with insertion (upsert: replace if exists)
    new_items: list[TaskItem] = []
    for schema in req.tasks:
        item = _schema_to_task_item(schema)
        item.assigned_to = board.agent_id
        if schema.task_id in board.tasks:
            logger.info(
                "Insert replacing existing task %s", schema.task_id,
            )
            del board.tasks[schema.task_id]
        new_items.append(item)

    if not new_items:
        return InsertTasksResponse(inserted=0, task_ids=[])

    if req.after_task_id and req.after_task_id in board.tasks:
        # Rebuild dict with insertion point
        rebuilt: dict[str, TaskItem] = {}
        for tid, task in board.tasks.items():
            rebuilt[tid] = task
            if tid == req.after_task_id:
                for ni in new_items:
                    rebuilt[ni.task_id] = ni
        board.tasks = rebuilt
    else:
        # Append at end
        for ni in new_items:
            board.tasks[ni.task_id] = ni

    board._persist()  # v117-B1: direct mutations above bypass mutation methods
    _notify_wake()
    inserted_ids = [ni.task_id for ni in new_items]
    logger.info(
        "Inserted %d tasks after %s: %s",
        len(new_items),
        req.after_task_id,
        inserted_ids,
    )
    return InsertTasksResponse(inserted=len(new_items), task_ids=inserted_ids)
