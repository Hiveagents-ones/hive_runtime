# -*- coding: utf-8 -*-
"""HiveCore Agent Executor - A2A AgentExecutor implementation.

Each ECS container runs one instance of this executor.
It receives task descriptions via A2A protocol, executes them
using Claude Code CLI (in the same container), and streams
progress + artifacts back to the orchestrator.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

from a2a.server.agent_execution import AgentExecutor, RequestContext
from a2a.server.events import EventQueue
from a2a.server.tasks import TaskUpdater
from a2a.types import (
    Artifact,
    DataPart,
    Message,
    Part,
    TaskArtifactUpdateEvent,
    TaskState,
    TaskStatus,
    TaskStatusUpdateEvent,
    TextPart,
)
from a2a.utils import new_agent_text_message, new_task

from ._hooks import wait_optional_runtime_prewarm

logger = logging.getLogger(__name__)

# Tools the critic must not invoke. Mirrors
# _plan_critique.CRITIC_DISALLOWED_TOOLS in the backend repo
# (see /Users/prayer/yiju/backend/orchestration/_plan_critique.py:38).
# Sidecar duplicates the list because executor.py runs in the
# agent container which has no access to backend modules.
CRITIC_DISALLOWED_TOOLS = [
    "Edit",
    "Write",
    "MultiEdit",
    "NotebookEdit",
    "Bash",
    "WebFetch",
    "WebSearch",
]

# A planner is also read-only, and must only describe a user gate as a
# future worker step.  Opening the gate here cannot be associated with an
# active board task, so keep both confirmation tool names out of this phase.
PLAN_DISALLOWED_TOOLS = [
    *CRITIC_DISALLOWED_TOOLS,
    "request_confirmation",
    "mcp__user-gate__request_confirmation",
]

_USER_GATE_REQUIRED = "user_gate_preflight_required"
_USER_GATE_QUESTION = "user_gate_preflight_question"
_USER_GATE_APPROVED = "user_gate_preflight_approved"
_USER_GATE_ROUND_ID = "execution_round_id"
_USER_GATE_REQUEST_ID = "user_gate_preflight_request_id"
_USER_GATE_QUESTION_DIGEST = "user_gate_preflight_question_digest"
_SERVICE_ENV_KEYS = {"MY_SERVICE_PORT"}


def _allow_mcp_servers(
    mcp_config: str,
    server_names: set[str],
) -> str:
    """Return an MCP config containing only the named registrations."""
    try:
        config = json.loads(mcp_config or "{}")
    except (json.JSONDecodeError, TypeError):
        config = {}
    if not isinstance(config, dict):
        config = {}
    servers = config.get("mcpServers")
    if not isinstance(servers, dict):
        servers = {}
    else:
        servers = dict(servers)
    config["mcpServers"] = {
        name: server
        for name, server in servers.items()
        if name in server_names
    }
    return json.dumps(config, ensure_ascii=False)


def _refresh_service_environment(
    services_path: str = "/workspace/shared/services.json",
    agent_id: str | None = None,
) -> dict[str, str]:
    """Refresh late-bound service ports in the sidecar process env."""
    for old_key in tuple(_SERVICE_ENV_KEYS):
        os.environ.pop(old_key, None)

    if not os.path.isfile(services_path):
        return {}

    try:
        from .service_ownership import environment_lines

        assignments = environment_lines(
            services_path,
            agent_id if agent_id is not None else os.environ.get(
                "AGENT_ID", "",
            ),
        )
    except Exception as exc:
        logger.warning("[service-env] refresh failed: %s", exc)
        return {}

    applied: dict[str, str] = {}
    for assignment in assignments:
        key, separator, value = str(assignment).partition("=")
        if (
            separator != "="
            or not key
            or key != key.upper()
            or key[0].isdigit()
            or not key.replace("_", "").isalnum()
        ):
            continue
        os.environ[key] = value
        _SERVICE_ENV_KEYS.add(key)
        applied[key] = value
    logger.info(
        "[service-env] refreshed for %s: %s",
        agent_id or os.environ.get("AGENT_ID", ""),
        sorted(applied),
    )
    return applied


async def _resolve_board_confirmation(question: str, role: str) -> str:
    """Open the existing task-board user gate outside the model loop."""
    import httpx
    from user_gate.server import _resolve_confirmation, _self_base_url

    async with httpx.AsyncClient(timeout=30) as client:
        return await _resolve_confirmation(
            question,
            client=client,
            base_url=_self_base_url(),
            agent_id=role,
        )


class HiveCoreAgentExecutor(AgentExecutor):
    """A2A executor that delegates code tasks to Claude Code CLI.

    Environment variables used:
        AGENT_ROLE: Agent role name (e.g. "backend", "frontend").
        AGENT_TEMPLATE: P-G 躯壳模板 id (code-backend/code-frontend/design/research).
            Currently informational — CLAUDE.md selection is done by the
            orchestrator before sidecar start (see backend
            ``orchestration.agent_templates``).
        AGENT_PERSONA: P-G 装配阶段用户挑的人设文本.  Prepended to the
            system prompt as a "## Persona" section so the Claude Code
            child process picks it up on every spawn.
        AGENT_SYSTEM_PROMPT: System prompt injected before each task.
        WORKSPACE_DIR: Root workspace directory (contains delivery/ and working/).
        ANTHROPIC_API_KEY: API key for Claude Code CLI.
        ANTHROPIC_BASE_URL: Optional base URL override for LLM provider.
        ANTHROPIC_AUTH_TOKEN: Optional auth token (e.g. OpenRouter).
        CLAUDE_CODE_MODEL: Optional model override.
        CLAUDE_CODE_MAX_TURNS: Max ReAct turns (default 30).

    Args:
        board: Shared AgentTaskBoard instance managed via /taskboard endpoints.
            The executor reads from this board for board-driven execution.
    """

    def __init__(
        self,
        board: Any = None,
        wake_event: asyncio.Event | None = None,
    ) -> None:
        self.role = os.environ.get("AGENT_ROLE", "developer")
        self.system_prompt = os.environ.get("AGENT_SYSTEM_PROMPT", "")
        # P-G.1: persona is user-selected at 装配 (team picker UI) and
        # propagated as AGENT_PERSONA env by orchestration/multi_container.py.
        # Empty string when caller has not migrated (back-compatible).
        self.persona = os.environ.get("AGENT_PERSONA", "")
        self.workspace = os.environ.get("WORKSPACE_DIR", "/workspace")
        # Work directly in the workspace root (git worktree).
        # No working/delivery subdirectory split — eliminates rsync.
        self.working_dir = self.workspace
        # No artificial turn limit — let agents work until done.
        # Loop prevention relies on idle_timeout (300s) and Claude
        # Code's built-in loop detection, not turn count.
        self.max_turns = int(os.environ.get("CLAUDE_CODE_MAX_TURNS", "0"))
        self.model = os.environ.get("CLAUDE_CODE_MODEL", "")

        os.makedirs(self.working_dir, exist_ok=True)
        # Sidecar mode: shared volume is at /shared, create symlink
        # so code referencing /workspace/shared/ still works.
        # Sidecar volumes are at /shared and /repos to avoid nested mounts.
        # Create symlinks so paths like /workspace/shared/ and
        # /workspace/repos/X.git (git remote URLs) still work.
        for vol_name in ("shared", "repos"):
            src = f"/{vol_name}"
            dst = os.path.join(self.workspace, vol_name)
            if os.path.isdir(src) and not os.path.exists(dst):
                try:
                    os.symlink(src, dst)
                except OSError:
                    pass
        self._ensure_gitignore()
        self._current_process: asyncio.subprocess.Process | None = None
        self.board = board  # AgentTaskBoard — shared with taskboard_routes
        self._wake_event = wake_event  # set by taskboard_routes on state change
        # One sidecar owns one board. A reconnect can create another A2A
        # request while the first session is waiting, so serialize all board
        # sessions rather than relying on A2A messageId as an idempotency key.
        self._board_execution_lock = asyncio.Lock()
        self._board_execution_task: asyncio.Task | None = None

        # Shared project memory — all agents read/write to the same file
        self._project_memory = self._init_project_memory()

    def _usage_with_identity(
        self, usage: dict[str, Any], *, task_seq: Any,
    ) -> dict[str, Any]:
        """Annotate a usage dict with this agent's identity + task seq.

        v163 A2A usage sub-bug fix: per-agent usage reported in task
        artifacts (``code-output`` / ``board-task-{tid}``) previously
        carried token counts but no agent identity, forcing the
        backend to rely solely on connection-level ``agent_id``
        tracking. Stamping ``agent_no``/``task_seq`` directly onto the
        usage payload makes it self-describing so any consumer of the
        artifact data (not just the live orchestrator stream) can
        attribute usage without external context.

        Args:
            usage (`dict[str, Any]`):
                Usage dict from ``RunResult.usage`` (token counts,
                ``total_cost_usd``, etc). Not mutated — a shallow copy
                is returned.
            task_seq (`Any`):
                Identifier for this task run (board task id, or A2A
                task id for legacy single-task mode). Used by the
                backend to build an idempotent ``span_id``.

        Returns:
            `dict[str, Any]`:
                Shallow copy of ``usage`` with ``agent_no`` and
                ``task_seq`` keys added.
        """
        annotated = dict(usage) if usage else {}
        annotated["agent_no"] = self.role
        annotated["task_seq"] = task_seq
        return annotated

    # ------------------------------------------------------------------
    # A2A interface
    # ------------------------------------------------------------------

    async def execute(
        self,
        context: RequestContext,
        event_queue: EventQueue,
    ) -> None:
        """Handle an incoming A2A message.

        Two execution modes:

        **Board mode** — if the agent's TaskBoard has pending tasks, execute
        them sequentially from the board.  The orchestrator pushes tasks via
        ``POST /taskboard/tasks`` first, then sends a single A2A message
        (content is treated as supplementary context).

        **Legacy mode** — if the board is empty, treat the A2A message body
        as a single task description and execute it directly (unchanged from
        the previous stateless behaviour).
        """
        if context.current_task:
            task = context.current_task
        elif context.message:
            task = new_task(request=context.message)
        else:
            return

        updater = TaskUpdater(
            event_queue, task_id=task.id, context_id=task.context_id
        )

        task_description = _extract_text(context.message)

        # ── Planner mode (plan-critique synthetic request) ────────
        # Planner requests arrive as direct A2A messages.  They must not
        # enter board mode: batched plan-critique calls can target the same
        # sidecar concurrently, and multiple board executors would race on
        # the shared board's current_task_id.
        if _is_plan_query(context.message):
            logger.info(
                "[%s] Plan-only task: %s...",
                self.role, task_description[:80],
            )
            await self._handle_plan_query(
                task_description, event_queue, task, updater,
            )
            return

        # ── Critic mode (plan-critique synthetic request) ─────────
        # The orchestrator's `_invoke_agent_for_critic` pushes the
        # full critic prompt as an A2A message tagged with
        # `metadata.plan_critique_critic == "true"`. Route to a
        # dedicated handler so the agent runs the critic prompt as
        # a self-contained instruction (read-only) rather than
        # executing it as a normal work task. This must come before
        # the peer-query check because both use metadata.
        if _is_critic_query(context.message):
            logger.info(
                "[%s] Critic task: %s...",
                self.role, task_description[:80],
            )
            await self._handle_critic_query(
                task_description, event_queue, task, updater,
            )
            return

        # ── Peer query mode (A2A inter-agent communication) ──────
        # Another agent sent a question via standard A2A protocol.
        # Handle it with a lightweight Claude process (read-only,
        # short max_turns) without blocking the main board execution.
        if _is_peer_query(context.message):
            logger.info(
                "[%s] Peer query from %s: %s...",
                self.role,
                _get_peer_query_sender(context.message),
                task_description[:80],
            )
            await self._handle_peer_query(
                task_description, event_queue, task, updater,
            )
            return

        # ── Decide execution mode ─────────────────────────────────
        # Board mode activates when the board has ANY tasks (pending or
        # blocked).  The loop handles waiting for blocked tasks to be
        # unlocked by the orchestrator.
        use_board = (
            self.board is not None
            and len(self.board.tasks) > 0
        )

        if use_board:
            logger.info(
                "[%s] Board mode: %d pending task(s)",
                self.role, len(self.board.get_pending_tasks()),
            )
            await self._join_or_start_board_session(
                event_queue, task, updater, task_description,
            )
            return

        # ── Legacy single-task mode ───────────────────────────────
        if not task_description:
            await updater.failed(
                new_agent_text_message(
                    "No task description provided.",
                    task.context_id,
                    task.id,
                )
            )
            return

        logger.info("[%s] Legacy mode: %s...", self.role, task_description[:120])
        await self._execute_single_task(
            task_description, event_queue, task, updater,
        )

    async def _execute_single_task(
        self,
        task_description: str,
        event_queue: EventQueue,
        task: Any,
        updater: TaskUpdater,
    ) -> None:
        """Execute a single task (legacy A2A-per-node mode)."""
        _refresh_service_environment()
        # Report WORKING
        await event_queue.enqueue_event(
            TaskStatusUpdateEvent(
                task_id=task.id,
                context_id=task.context_id,
                status=TaskStatus(state=TaskState.working),
                final=False,
            )
        )

        start = time.monotonic()
        result = await self._run_claude_code(
            task_description, event_queue, task
        )
        elapsed = time.monotonic() - start

        delivery_ok = await self._deliver_workspace()
        files = await self._list_workspace_files()

        artifact = Artifact(
            artifact_id="code-output",
            name=f"{self.role}-output",
            parts=[
                Part(root=TextPart(text=result["output"][:50_000])),
                Part(
                    root=DataPart(
                        data={
                            "files": files,
                            "success": result["success"],
                            "delivered": delivery_ok,
                            "elapsed_seconds": round(elapsed, 1),
                            "usage": self._usage_with_identity(
                                result.get("usage", {}), task_seq=task.id,
                            ),
                        }
                    )
                ),
            ],
        )
        await event_queue.enqueue_event(
            TaskArtifactUpdateEvent(
                task_id=task.id,
                context_id=task.context_id,
                artifact=artifact,
                last_chunk=True,
            )
        )

        summary = (
            f"[{self.role}] Completed in {elapsed:.0f}s, {len(files)} files"
            if result["success"]
            else f"[{self.role}] Failed: {result['error'][:200]}"
        )
        msg = new_agent_text_message(summary, task.context_id, task.id)
        if result["success"]:
            await updater.complete(msg)
        else:
            await updater.failed(msg)

    async def _join_or_start_board_session(
        self,
        event_queue: EventQueue,
        task: Any,
        updater: TaskUpdater,
        supplementary_context: str,
    ) -> Any:
        """Join an active board session instead of reentering its board.

        A2A reconnects can deliver the same stable message while the first
        stream is still blocked in a user gate.  The shared task is the
        sidecar's singleflight record; joiners observe its result and never
        start the next pending board item.
        """
        active = getattr(self, '_board_execution_task', None)
        if active is not None and not active.done():
            result = await asyncio.shield(active)
            await self._finish_joined_board_session(task, updater)
            return result
        async with self._board_execution_lock:
            active = getattr(self, '_board_execution_task', None)
            if active is None or active.done():
                active = asyncio.create_task(self._execute_board(
                    event_queue, task, updater, supplementary_context,
                ))
                self._board_execution_task = active
        try:
            return await asyncio.shield(active)
        finally:
            if active.done() and self._board_execution_task is active:
                self._board_execution_task = None

    async def _finish_joined_board_session(
        self, task: Any, updater: TaskUpdater | None,
    ) -> None:
        """Terminate a duplicate A2A stream after it joins a board session."""
        if updater is None or task is None:
            return
        summary = f"[{self.role}] Joined existing board execution session"
        message = new_agent_text_message(summary, task.context_id, task.id)
        if getattr(self.board, 'status', '') == 'completed':
            await updater.complete(message)
        else:
            await updater.failed(message)

    # ------------------------------------------------------------------
    # Board-driven execution
    # ------------------------------------------------------------------

    async def _ensure_user_gate_preflight(self, task_item: Any) -> str:
        """Verify the orchestrator-owned token before a worker can write."""
        metadata = task_item.metadata or {}
        if str(metadata.get(_USER_GATE_REQUIRED, "")).lower() != "true":
            return ""
        question = str(metadata.get(_USER_GATE_QUESTION, "")).strip()
        if not question:
            return "error: gated task has no preflight question"
        expected_digest = hashlib.sha256(question.encode("utf-8")).hexdigest()
        expected_round = os.environ.get("EXECUTION_ROUND_ID", "")
        if (
            str(metadata.get(_USER_GATE_APPROVED, "")).lower() != "true"
            or not expected_round
            or not metadata.get(_USER_GATE_REQUEST_ID)
            or metadata.get(_USER_GATE_QUESTION_DIGEST) != expected_digest
            or metadata.get(_USER_GATE_ROUND_ID) != expected_round
        ):
            return "error: missing or stale orchestrator preflight token"
        return "yes"

    async def _execute_board(
        self,
        event_queue: EventQueue,
        task: Any,
        updater: TaskUpdater,
        supplementary_context: str,
    ) -> None:
        """Process all pending tasks from the agent's TaskBoard.

        Iterates through PENDING tasks in board order:
        1. Mark task IN_PROGRESS
        2. Build a contextual prompt (system + completed tasks + current task)
        3. Run Claude Code CLI
        4. Mark COMPLETED/FAILED, deliver workspace
        5. Emit a per-task artifact so orchestrator can track per-node status
        6. Check for newly inserted tasks, then continue

        Args:
            event_queue: A2A event queue for streaming status/artifacts.
            task: A2A task object (represents the board execution session).
            updater: A2A task updater for final complete/fail.
            supplementary_context: Extra context from the A2A message body.
        """
        from hivecore_core.ones.task_board import TaskItemStatus
        # v125: re-ensure /workspace/shared symlink at every board entry.
        # ECI's ws-{i} mount overlay only fully completes some time after
        # agent_server startup, so a single create_app-time call may miss
        # the post-overlay state. Calling here guarantees that every
        # board execution sees /workspace/shared correctly resolved.
        try:
            from ._hooks import ensure_workspace_shared_symlink
            ensure_workspace_shared_symlink()
        except Exception as exc:
            logger.debug("[shared-symlink] board entry re-ensure skipped: %s", exc)
        _refresh_service_environment()

        board = self.board
        total_elapsed = 0.0
        task_results: list[dict[str, Any]] = []
        total_usage: dict[str, Any] = {}

        # Report session start
        await event_queue.enqueue_event(
            TaskStatusUpdateEvent(
                task_id=task.id,
                context_id=task.context_id,
                status=TaskStatus(state=TaskState.working),
                final=False,
            )
        )

        # MCP hot-reload retry tracking: when an agent requests MCP
        # installation from the MCP Agent and includes the reload
        # marker in its output, the task is re-queued so the next
        # claude process can use the newly installed MCP.
        _mcp_retry_counts: dict[str, int] = {}
        _MCP_MAX_RETRIES = 2  # max re-queues per task due to MCP reload

        # Timeout / error retry tracking: when a task fails due to
        # CLI timeout or transient API errors, retry up to N times
        # before marking it as failed.
        _error_retry_counts: dict[str, int] = {}
        _ERROR_MAX_RETRIES = 2  # max retries per task for timeout/errors

        # Loop (circuit-breaker) retry tracking: when a task triggers
        # the circuit breaker, retry ONCE with a reflective prompt that
        # tells the agent what went wrong and asks for a different approach.
        _loop_retry_counts: dict[str, int] = {}
        _LOOP_MAX_RETRIES = 1  # one reflection retry per task

        # Completion-gate retry tracking: when a task reports success but
        # its template-declared completion gate (metadata.completion_gate)
        # exits non-zero, re-queue the task with the gate output injected
        # so the agent fixes it.  After _GATE_MAX_RETRIES failures we let
        # the task through but stamp gate_failed=true on its artifact so
        # the orchestrator is not blocked indefinitely.
        _gate_retry_counts: dict[str, int] = {}
        _GATE_MAX_RETRIES = 2

        # Wait config — in continuous-roundtable mode the orchestrator
        # sets AGENT_IDLE_TIMEOUT to a large value (e.g. 600) so the
        # agent stays alive between coding and fix rounds.
        short_wait = int(os.environ.get("AGENT_IDLE_TIMEOUT", "6"))
        max_idle_seconds = max(short_wait, 600)  # blocked-task ceiling
        idle_since: float | None = None

        while True:
            unresolved_gate = [
                item for item in board.tasks.values()
                if item.status == TaskItemStatus.BLOCKED
                and (item.metadata or {}).get("user_gate_request_id")
                and not (item.metadata or {}).get("user_gate_reply")
            ]
            if unresolved_gate:
                # A previous session is waiting for a runtime gate. Never
                # advance to task-2 merely because it remains pending.
                await self._wait_for_wake(timeout=30)
                continue
            # Skip cancelled tasks — they remain on the board for audit
            # but the agent never executes them.
            pending = [
                t for t in board.get_pending_tasks()
                if t.status != TaskItemStatus.CANCELLED
            ]
            if not pending:
                blocked = [
                    t for t in board.tasks.values()
                    if t.status == TaskItemStatus.BLOCKED
                ]
                if blocked:
                    # Blocked tasks exist — wait for orchestrator to PATCH
                    # them to pending.  The wake event fires instantly when
                    # that PATCH arrives.  No timeout: blocking dependencies
                    # declared by the team must be honoured — if the
                    # upstream agent takes 2 hours, we wait 2 hours.
                    elapsed = (
                        time.monotonic() - idle_since
                        if idle_since else 0
                    )
                    if idle_since is None:
                        idle_since = time.monotonic()
                    # Log progress every 5 minutes so it's clear we're
                    # alive and waiting, not stuck.
                    if elapsed > 0 and int(elapsed) % 300 < 31:
                        logger.info(
                            "[%s] Waiting for %d blocked task(s) "
                            "(%.0fs elapsed)",
                            self.role, len(blocked), elapsed,
                        )
                    await self._wait_for_wake(timeout=30)
                    continue
                # No pending AND no blocked — brief wait for late inserts
                if idle_since is None:
                    idle_since = time.monotonic()
                elif time.monotonic() - idle_since > short_wait:
                    break
                await self._wait_for_wake(timeout=short_wait)
                continue
            idle_since = None  # Reset when we find work

            task_item = pending[0]
            tid = task_item.task_id
            completed_count = len(board.get_completed_tasks())
            total_count = len(board.tasks)

            logger.info(
                "[%s] Board task %d/%d: %s — %s",
                self.role, completed_count + 1, total_count,
                tid, task_item.description[:80],
            )

            # Mark in-progress
            board.start_task(tid)

            # Deterministic preflight: a model prompt is not a write barrier.
            # For confirmation-gated rounds, open the existing task-board
            # user gate before spawning Claude Code, so no Edit/Write/Bash
            # operation can happen before the user answers yes.
            preflight_answer = await self._ensure_user_gate_preflight(task_item)
            if preflight_answer not in ("", "yes"):
                gate_error = (
                    "User-gate preflight did not approve execution: "
                    f"{preflight_answer}"
                )
                logger.warning("[%s] %s", self.role, gate_error)
                board.fail_task(tid, gate_error)
                for remaining in board.get_pending_tasks():
                    remaining.cancel()
                board._persist()
                task_results.append({
                    "task_id": tid,
                    "success": False,
                    "gate_failed": True,
                    "elapsed_seconds": 0.0,
                    "output": "",
                    "error": gate_error,
                    "usage": {},
                })
                break

            # Emit board-task-start-{tid} artifact so the orchestrator
            # knows the precise moment this task transitioned from
            # pending → in_progress. Needed by the WorkSpace gantt
            # which renders absolute-time bars (the completion artifact
            # alone tells us "done" but not when it started).
            task_started_at = datetime.now(timezone.utc).isoformat()
            start_artifact = Artifact(
                artifact_id=f"board-task-start-{tid}",
                name=f"{self.role}-{tid}-start",
                parts=[
                    Part(root=DataPart(
                        data={
                            "board_task_id": tid,
                            "started_at": task_started_at,
                            "description": task_item.description[:500],
                        }
                    )),
                ],
            )
            await event_queue.enqueue_event(
                TaskArtifactUpdateEvent(
                    task_id=task.id,
                    context_id=task.context_id,
                    artifact=start_artifact,
                    last_chunk=False,
                )
            )

            # Status update to orchestrator
            status_msg = new_agent_text_message(
                f"[{self.role}] Starting task {completed_count + 1}/{total_count}: "
                f"{task_item.description[:100]}",
                task.context_id,
                task.id,
            )
            await event_queue.enqueue_event(
                TaskStatusUpdateEvent(
                    task_id=task.id,
                    context_id=task.context_id,
                    status=TaskStatus(
                        state=TaskState.working,
                        message=status_msg,
                    ),
                    final=False,
                )
            )

            # Build contextual prompt
            prompt = self._build_board_prompt(
                task_item, supplementary_context,
            )
            if (task_item.metadata or {}).get(_USER_GATE_APPROVED) == "true":
                prompt += (
                    "\n\n## 平台确认状态\n\n"
                    "平台已在本轮任何写入发生前取得用户回复 yes。"
                    "不要再次调用确认工具；现在按已确认的需求实施。"
                )

            # Execute
            start = time.monotonic()
            _refresh_service_environment()
            result = await self._run_claude_code(prompt, event_queue, task)
            elapsed = time.monotonic() - start
            total_elapsed += elapsed

            # Accumulate usage
            for k, v in result.get("usage", {}).items():
                if isinstance(v, (int, float)):
                    total_usage[k] = total_usage.get(k, 0) + v
                else:
                    total_usage[k] = v

            success = result["success"]

            # ── MCP reload detection ──────────────────────────────
            # If the agent asked the MCP Agent to install a new MCP
            # server, the current claude process couldn't use it
            # (--mcp-config is set at startup).  The agent signals
            # this by including [MCP_RELOAD] in its output.  We
            # re-queue the task so a fresh claude process picks up
            # the updated AGENT_MCP_CONFIG env var.
            output_text = result.get("output", "")
            retries = _mcp_retry_counts.get(tid, 0)

            if "[MCP_RELOAD]" in output_text and retries < _MCP_MAX_RETRIES:
                _mcp_retry_counts[tid] = retries + 1
                task_item.status = TaskItemStatus.PENDING
                task_item.output = None
                task_item.error = None
                board.current_task_id = None
                logger.info(
                    "[%s] Task %s requested MCP reload "
                    "(retry %d/%d) — re-queuing",
                    self.role, tid, retries + 1, _MCP_MAX_RETRIES,
                )
                reload_msg = new_agent_text_message(
                    f"[{self.role}] New MCP installed, "
                    f"re-executing task with updated tools "
                    f"(retry {retries + 1})",
                    task.context_id,
                    task.id,
                )
                await event_queue.enqueue_event(
                    TaskStatusUpdateEvent(
                        task_id=task.id,
                        context_id=task.context_id,
                        status=TaskStatus(
                            state=TaskState.working,
                            message=reload_msg,
                        ),
                        final=False,
                    )
                )
                continue  # Back to while loop — picks up same task

            # ── Timeout / API error retry ────────────────────────
            error_text = result.get("error", "")
            _err_lower = error_text.lower()
            is_retryable = (
                not success
                and (
                    "timed out" in _err_lower
                    or "timeout" in _err_lower
                    or "idle" in _err_lower
                    or "no output" in _err_lower
                    or "connect" in _err_lower
                    or "rate limit" in _err_lower
                    or "429" in error_text
                    or "503" in error_text
                    or "502" in error_text
                )
            )
            err_retries = _error_retry_counts.get(tid, 0)
            if is_retryable and err_retries < _ERROR_MAX_RETRIES:
                _error_retry_counts[tid] = err_retries + 1
                task_item.status = TaskItemStatus.PENDING
                task_item.output = None
                task_item.error = None
                board.current_task_id = None
                logger.info(
                    "[%s] Task %s failed with retryable error "
                    "(%s), retry %d/%d — re-queuing",
                    self.role, tid, error_text[:100],
                    err_retries + 1, _ERROR_MAX_RETRIES,
                )
                retry_msg = new_agent_text_message(
                    f"[{self.role}] Task {tid} failed ({error_text[:60]}), "
                    f"retrying ({err_retries + 1}/{_ERROR_MAX_RETRIES})",
                    task.context_id,
                    task.id,
                )
                await event_queue.enqueue_event(
                    TaskStatusUpdateEvent(
                        task_id=task.id,
                        context_id=task.context_id,
                        status=TaskStatus(
                            state=TaskState.working,
                            message=retry_msg,
                        ),
                        final=False,
                    )
                )
                # Brief backoff before retry
                await asyncio.sleep(5 * (err_retries + 1))
                continue  # Back to while loop — retries same task

            # ── Loop (circuit-breaker) reflection retry ────────
            is_loop = (
                not success
                and "loop detected" in error_text.lower()
            )
            loop_retries = _loop_retry_counts.get(tid, 0)
            if is_loop and loop_retries < _LOOP_MAX_RETRIES:
                _loop_retry_counts[tid] = loop_retries + 1
                task_item.status = TaskItemStatus.PENDING
                task_item.output = None
                task_item.error = None
                board.current_task_id = None

                # Inject reflection context so the next run knows
                # what went wrong and must take a different approach.
                # v106 T2 — for curl/http loops, point the agent at
                # svc-logs before it runs the same request again.
                loop_detail = error_text.replace("Loop detected: ", "")
                task_item.description = _build_loop_reflection_prompt(
                    loop_detail, task_item.description,
                )

                logger.info(
                    "[%s] Task %s hit circuit breaker (%s), "
                    "reflection retry %d/%d — re-queuing with "
                    "reflective prompt",
                    self.role, tid, loop_detail[:80],
                    loop_retries + 1, _LOOP_MAX_RETRIES,
                )
                reflect_msg = new_agent_text_message(
                    f"[{self.role}] Task {tid} 循环熔断 "
                    f"({loop_detail[:60]}), "
                    f"反思重试 ({loop_retries + 1}/{_LOOP_MAX_RETRIES})",
                    task.context_id,
                    task.id,
                )
                await event_queue.enqueue_event(
                    TaskStatusUpdateEvent(
                        task_id=task.id,
                        context_id=task.context_id,
                        status=TaskStatus(
                            state=TaskState.working,
                            message=reflect_msg,
                        ),
                        final=False,
                    )
                )
                await asyncio.sleep(3)
                continue  # Back to while loop — retries with reflection

            # ── Completion gate ───────────────────────────────────
            # When the task reported success and its role template
            # declared a completion gate (metadata.completion_gate),
            # run it in the working dir. A non-zero exit means the
            # agent's "success" is not trustworthy (e.g. round a26d3d6f:
            # import error → service never listened → curl 000). Re-queue
            # with the gate output injected so the agent fixes it. After
            # _GATE_MAX_RETRIES failures, let it through but flag
            # gate_failed so the orchestrator is not blocked forever.
            gate_failed = False
            gate_cmd = (task_item.metadata or {}).get("completion_gate", "")
            if success and gate_cmd:
                gate_ok, gate_tail = await self._run_completion_gate(gate_cmd)
                if not gate_ok:
                    gate_retries = _gate_retry_counts.get(tid, 0)
                    if gate_retries < _GATE_MAX_RETRIES:
                        _gate_retry_counts[tid] = gate_retries + 1
                        task_item.status = TaskItemStatus.PENDING
                        task_item.output = None
                        task_item.error = None
                        board.current_task_id = None
                        task_item.description = _build_gate_retry_prompt(
                            gate_tail, task_item.description,
                        )
                        logger.warning(
                            "[%s] Task %s completion gate FAILED "
                            "(retry %d/%d) — re-queuing with gate output",
                            self.role, tid, gate_retries + 1,
                            _GATE_MAX_RETRIES,
                        )
                        gate_msg = new_agent_text_message(
                            f"[{self.role}] Task {tid} 完成门未通过, "
                            f"修复重试 ({gate_retries + 1}/{_GATE_MAX_RETRIES})",
                            task.context_id,
                            task.id,
                        )
                        await event_queue.enqueue_event(
                            TaskStatusUpdateEvent(
                                task_id=task.id,
                                context_id=task.context_id,
                                status=TaskStatus(
                                    state=TaskState.working,
                                    message=gate_msg,
                                ),
                                final=False,
                            )
                        )
                        await asyncio.sleep(2)
                        continue  # Back to while loop — retries same task
                    # Retries exhausted — let it through but flag it.
                    gate_failed = True
                    logger.warning(
                        "[%s] Task %s completion gate still failing after "
                        "%d retries — passing through with gate_failed=true",
                        self.role, tid, _GATE_MAX_RETRIES,
                    )

            task_result = {
                "task_id": tid,
                "success": success,
                "gate_failed": gate_failed,
                "elapsed_seconds": round(elapsed, 1),
                "output": result["output"][:10_000],
                "error": result.get("error", ""),
                "usage": result.get("usage", {}),
            }
            task_results.append(task_result)

            # Update board
            if success:
                board.complete_task(tid, result["output"][:500])
            elif result.get("error_type") in ("loop", "idle_timeout"):
                board.fail_task(
                    tid,
                    f"[{result['error_type']}] retries exhausted: "
                    f"{result.get('output', '')[:400]}",
                )
                logger.warning(
                    "[%s] Task %s: %s — marked failed (retries "
                    "exhausted)",
                    self.role, tid, result["error_type"],
                )
            else:
                board.fail_task(tid, result.get("error", "")[:500])

            # Clean up orphan background servers before next task
            await self._cleanup_between_tasks()

            # Emit per-task artifact (orchestrator uses board_task_id to
            # update topology and unblock cross-agent dependencies).
            # No file delivery here — commit once after all tasks complete.
            per_task_artifact = Artifact(
                artifact_id=f"board-task-{tid}",
                name=f"{self.role}-{tid}",
                parts=[
                    Part(root=DataPart(
                        data={
                            "board_task_id": tid,
                            "success": success,
                            "gate_failed": gate_failed,
                            "delivered": False,
                            "elapsed_seconds": round(elapsed, 1),
                            "usage": self._usage_with_identity(
                                result.get("usage", {}), task_seq=tid,
                            ),
                            "error": result.get("error", "")[:500],
                        }
                    )),
                ],
            )
            logger.info(
                "[%s] EMIT board-task-%s success=%s",
                self.role, tid, success,
            )
            await event_queue.enqueue_event(
                TaskArtifactUpdateEvent(
                    task_id=task.id,
                    context_id=task.context_id,
                    artifact=per_task_artifact,
                    last_chunk=False,
                )
            )

        # ── Board execution finished ──────────────────────────────
        # Single delivery: commit all work to the git worktree branch.
        await self._deliver_workspace()
        completed = board.get_completed_tasks()
        failed = [
            t for t in board.tasks.values()
            if t.status == TaskItemStatus.FAILED
        ]
        cancelled = [
            t for t in board.tasks.values()
            if t.status == TaskItemStatus.CANCELLED
        ]
        # Board succeeds if no task EXPLICITLY failed.
        # Tasks that were never reached (still pending/blocked at
        # board exit due to idle timeout or dep stall) are NOT
        # failures — they just didn't run.  Treating them as
        # failures causes misleading agent_error SSE events for
        # runs where every actually-attempted task succeeded.
        all_success = len(failed) == 0 and len(completed) > 0
        files = await self._list_workspace_files()

        # Final summary artifact
        final_artifact = Artifact(
            artifact_id="board-summary",
            name=f"{self.role}-board-summary",
            parts=[
                Part(root=TextPart(
                    text=board.to_summary(),
                )),
                Part(root=DataPart(
                    data={
                        "board_mode": True,
                        "total_tasks": len(board.tasks),
                        "completed": len(completed),
                        "failed": len(failed),
                        "cancelled": len(cancelled),
                        "completion_rate": board.completion_rate(),
                        "total_elapsed_seconds": round(total_elapsed, 1),
                        "usage": total_usage,
                        "files": files,
                        "task_results": task_results,
                    }
                )),
            ],
        )
        await event_queue.enqueue_event(
            TaskArtifactUpdateEvent(
                task_id=task.id,
                context_id=task.context_id,
                artifact=final_artifact,
                last_chunk=True,
            )
        )

        # Keep the A2A state semantics (failed drives orchestrator retry)
        # but make the failure message say WHAT failed — a neutral
        # "Board complete: 8/9" rode the agent_error channel and showed
        # up in the UI as an error card with no discernible error.
        if all_success:
            summary = (
                f"[{self.role}] Board complete: "
                f"{len(completed)}/{len(board.tasks)} "
                f"tasks in {total_elapsed:.0f}s, {len(files)} files"
            )
            board.status = "completed"
            await updater.complete(
                new_agent_text_message(summary, task.context_id, task.id),
            )
        else:
            summary = (
                f"[{self.role}] Board incomplete: "
                f"{len(completed)}/{len(board.tasks)} done, "
                f"{len(failed)} failed, {len(cancelled)} cancelled "
                f"in {total_elapsed:.0f}s, {len(files)} files"
            )
            await updater.failed(
                new_agent_text_message(summary, task.context_id, task.id),
            )

    async def _cleanup_between_tasks(self) -> None:
        """Kill orphan background servers between board tasks.

        Claude Code runs may leave background servers (nohup uvicorn,
        npm run dev, etc.) that occupy ports needed by the next task.
        """
        import subprocess

        for port in [3000, 3050, 5173, 8000, 8080, 9000]:
            try:
                subprocess.run(
                    ["fuser", "-k", f"{port}/tcp"],
                    capture_output=True, timeout=5,
                )
            except (subprocess.TimeoutExpired, FileNotFoundError):
                pass
        for pattern in ["app.main:app", "app/main.py", "next dev", "npm run dev"]:
            try:
                subprocess.run(
                    ["pkill", "-f", pattern],
                    capture_output=True, timeout=5,
                )
            except (subprocess.TimeoutExpired, FileNotFoundError):
                pass
        logger.info("[%s] Cleanup: killed orphan processes on dev ports", self.role)
        # v124: re-ensure /workspace/shared → /shared symlink. ECI ws-{i}
        # mount overlay can clobber the symlink if Bash/Edit operations
        # touched the path; re-establishing here keeps shared/ visible to
        # the next board task's ClaudeRunner.
        try:
            from ._hooks import ensure_workspace_shared_symlink
            ensure_workspace_shared_symlink()
        except Exception as exc:
            logger.debug("[shared-symlink] cleanup re-ensure skipped: %s", exc)
        _refresh_service_environment()

    async def _run_completion_gate(
        self, gate_cmd: str,
    ) -> tuple[bool, str]:
        """Run a subtask's completion-gate command in the working dir.

        The gate command is a shell script declared by the agent's role
        template (metadata.completion_gate). The framework only executes
        it and interprets the exit code — all domain content (curl /
        import smoke / build checks) lives in the template.

        Runs under ``bash -c`` in ``self.working_dir`` inheriting the
        agent environment (so ``$MY_SERVICE_PORT`` etc. resolve), with a
        120s timeout. A timeout counts as a gate failure.

        Args:
            gate_cmd (`str`):
                Shell script to execute.

        Returns:
            `tuple[bool, str]`:
                ``(passed, output_tail)`` — ``passed`` is True only when
                the command exits 0; ``output_tail`` is the last 2000
                chars of combined stdout+stderr for agent feedback.
        """
        try:
            proc = await asyncio.create_subprocess_exec(
                "bash", "-c", gate_cmd,
                cwd=self.working_dir,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                env=os.environ.copy(),
            )
        except OSError as exc:
            logger.warning(
                "[%s] completion gate failed to launch: %s",
                self.role, exc,
            )
            return False, f"gate launch error: {exc}"

        try:
            stdout_data, _ = await asyncio.wait_for(
                proc.communicate(), timeout=120,
            )
        except asyncio.TimeoutError:
            try:
                proc.kill()
            except ProcessLookupError:
                pass
            logger.warning(
                "[%s] completion gate timed out after 120s", self.role,
            )
            return False, "COMPLETION-GATE TIMEOUT (120s)"

        output = (stdout_data or b"").decode("utf-8", errors="replace")
        passed = proc.returncode == 0
        logger.info(
            "[%s] completion gate rc=%s passed=%s",
            self.role, proc.returncode, passed,
        )
        return passed, output[-2000:]

    async def _wait_for_wake(self, timeout: float) -> None:
        """Wait for the wake event or timeout.

        The wake event is set by taskboard_routes when a task's status
        changes (e.g. blocked → pending).  This gives instant wake-up
        instead of polling.  Falls back to a simple sleep if no event.
        """
        if self._wake_event is not None:
            self._wake_event.clear()
            try:
                await asyncio.wait_for(
                    self._wake_event.wait(), timeout=timeout,
                )
            except asyncio.TimeoutError:
                pass
        else:
            await asyncio.sleep(timeout)

    def _build_board_prompt(
        self,
        current_task: Any,
        supplementary_context: str = "",
    ) -> str:
        """Build a contextual prompt for a board task.

        Includes:
        - System prompt
        - Workspace constraint
        - Completed task summaries (what's already done)
        - Current task description
        - Upcoming tasks overview (what's next)
        - Supplementary context from the orchestrator
        """
        from hivecore_core.ones.task_board import TaskItemStatus

        parts: list[str] = []

        # P-G.1: persona before system_prompt — identity precedes task.
        if self.persona:
            parts.append(f"## Persona\n\n{self.persona}")

        if self.system_prompt:
            parts.append(self.system_prompt)

        # Workspace constraint
        parts.append(
            f"## Workspace\n\n"
            f"Your working directory is: {self.working_dir}\n"
            f"Create all files directly in this directory or its subdirectories.\n"
            f"Do NOT create a project-name wrapper directory.\n"
            f"**NEVER `cd` to or modify files in `/workspace/delivery/`** — "
            f"that directory is managed by the orchestrator. All your edits "
            f"MUST stay within `{self.working_dir}`.\n"
            f"After completing your work, commit and push to origin. "
            f"See CLAUDE.md for git workflow."
        )

        # Shared directory
        shared_dir = "/workspace/shared"
        if os.path.isdir(shared_dir):
            shared_lines = [
                f"## Shared Directory\n",
                f"A shared directory exists at `{shared_dir}/` for inter-agent "
                f"communication:\n",
                f"- `{shared_dir}/contracts/` — API schemas and interface "
                f"agreements",
                f"- `{shared_dir}/messages/` — Notes from/to other agents",
            ]
            refs_index = os.path.join(shared_dir, "references", "_index.md")
            if os.path.isfile(refs_index):
                shared_lines.append(
                    f"- `{shared_dir}/references/` — **User-uploaded reference "
                    f"files**. Read `{refs_index}` for the manifest."
                )
            proto_dir = os.path.join(shared_dir, "prototypes")
            if os.path.isdir(proto_dir) and os.listdir(proto_dir):
                shared_lines.append(
                    f"- `{shared_dir}/prototypes/` — **UI/UX design prototypes**"
                )
            shared_lines.append(
                f"\nIf you define APIs that other agents consume, write the "
                f"schema to contracts/."
            )
            parts.append("\n".join(shared_lines))

            # ── Inject all contract files so agents see the full spec ──
            contracts_dir = os.path.join(shared_dir, "contracts")
            if os.path.isdir(contracts_dir):
                contract_parts = []
                try:
                    for fname in sorted(os.listdir(contracts_dir)):
                        fpath = os.path.join(contracts_dir, fname)
                        if not os.path.isfile(fpath):
                            continue
                        if fname.startswith("_"):
                            continue
                        with open(fpath, encoding="utf-8") as _cf:
                            content = _cf.read().strip()
                        if content:
                            ext = os.path.splitext(fname)[1]
                            lang = "json" if ext == ".json" else "markdown"
                            contract_parts.append(
                                f"### {fname}\n```{lang}\n"
                                f"{content[:3000]}\n```"
                            )
                except Exception:
                    pass
                if contract_parts:
                    parts.append(
                        "## API Contracts (Team Consensus — MANDATORY)\n\n"
                        "The following API contracts were agreed upon during "
                        "team consensus. You **MUST** follow these exactly.\n"
                        "If you need endpoints NOT listed here, implement them "
                        "AND write the spec to `/workspace/shared/contracts/` "
                        "so other agents and acceptance can see it.\n\n"
                        + "\n\n".join(contract_parts)
                    )

        # Domain knowledge from skills (injected during Phase A-1)
        skill_section = self._load_skill_knowledge()
        if skill_section:
            parts.append(skill_section)

        # Shared project memory (cross-agent decisions)
        memory_ctx = self._get_memory_context()
        if memory_ctx:
            parts.append(memory_ctx)

        # Team peers
        team_peers = os.environ.get("TEAM_PEERS", "")
        if team_peers:
            try:
                peers = json.loads(team_peers)
                if peers:
                    peer_lines = [
                        f"- {info.get('role', aid)} ({aid})"
                        for aid, info in peers.items()
                    ]
                    parts.append(
                        "## Team Members\n\n"
                        "Other agents working on this project:\n"
                        + "\n".join(peer_lines)
                    )
            except (ValueError, AttributeError):
                pass

        # ── Board context ─────────────────────────────────────────
        board = self.board

        # Completed tasks summary
        completed = board.get_completed_tasks()
        if completed:
            lines = ["## Completed Tasks\n"]
            for t in completed:
                output_preview = ""
                if t.output:
                    output_preview = f" — {t.output[:150]}"
                lines.append(f"- ✓ **{t.task_id}**: {t.description[:120]}"
                             f"{output_preview}")
            lines.append(
                "\nThe code from these tasks is already in your workspace. "
                "Build upon it — do NOT redo completed work."
            )
            parts.append("\n".join(lines))

        # Current task
        parts.append(
            f"## Current Task\n\n"
            f"**Task ID**: {current_task.task_id}\n\n"
            f"{current_task.description}"
        )

        # Upcoming tasks preview
        pending = board.get_pending_tasks()
        # Exclude current task from upcoming
        upcoming = [
            t for t in pending if t.task_id != current_task.task_id
        ]
        if upcoming:
            lines = ["## Upcoming Tasks\n"]
            for t in upcoming[:5]:
                lines.append(f"- {t.task_id}: {t.description[:100]}")
            if len(upcoming) > 5:
                lines.append(f"- ... and {len(upcoming) - 5} more")
            lines.append(
                "\nFocus on the current task. Structure your code so these "
                "upcoming tasks can build on it."
            )
            parts.append("\n".join(lines))

        # Supplementary context from orchestrator
        if supplementary_context:
            parts.append(
                f"## Additional Context\n\n{supplementary_context}"
            )

        return "\n\n".join(parts)

    async def _handle_peer_query(
        self,
        question: str,
        event_queue: EventQueue,
        task: Any,
        updater: TaskUpdater,
    ) -> None:
        """Handle a peer message (question or fix request).

        The receiving agent has full capability to read, edit, build,
        and push code.  Execution is bounded by idle_timeout (not
        max_turns) so the agent naturally stops when done.
        """
        await event_queue.enqueue_event(
            TaskStatusUpdateEvent(
                task_id=task.id,
                context_id=task.context_id,
                status=TaskStatus(state=TaskState.working),
                final=False,
            )
        )

        sender = _get_peer_query_sender(
            task.history[-1] if task.history else None,
        )

        peer_prompt = (
            f"你是 {self.role}，工作目录是 {self.working_dir}。\n"
            f"队友 {sender} 发来了一条消息。\n\n"
            f"## 消息内容\n\n{question}\n\n"
            f"## 你的行动\n\n"
            f"根据消息内容判断需要做什么：\n"
            f"- 如果是**提问**：阅读相关代码，简洁回答\n"
            f"- 如果是**修复请求**：\n"
            f"  1. 定位问题文件\n"
            f"  2. 修改代码\n"
            f"  3. 验证修改（build/test）\n"
            f"  4. `git add + git commit + git push origin main`\n"
            f"  5. 回复修复结果摘要\n"
            f"- 如果是**通知**：确认收到，必要时调整自己的代码\n\n"
            f"完成后简要回复处理结果。"
        )

        result = await self._run_claude_code(
            peer_prompt, event_queue, task,
        )  # max_turns=0 → uses self.max_turns, bounded by idle_timeout

        answer = result.get("output", "No answer available.")
        msg = new_agent_text_message(answer, task.context_id, task.id)

        if result.get("success"):
            await updater.complete(msg)
        else:
            await updater.failed(msg)

    async def _handle_critic_query(
        self,
        prompt: str,
        event_queue: EventQueue,
        task: Any,
        updater: TaskUpdater,
    ) -> None:
        """Run the critic prompt in this sidecar with read-only locks.

        The critic prompt is self-contained (built by build_critic_prompt
        upstream) and must NOT be wrapped by _build_prompt's worker
        template — wrapping would inject 'commit and push' guidance that
        contradicts the read-only contract.

        Hard guarantees enforced here:
        - raw_prompt=True bypasses _build_prompt
        - disallowed_tools=CRITIC_DISALLOWED_TOOLS makes claude CLI
          reject Edit/Write/MultiEdit/etc at the tool-use layer
        - max_turns=20 + idle_timeout_override=180 keeps critic
          bounded so it doesn't eat worker's budget
        - phase="plan-critique-prose" routes monitoring to its own
          namespace (instead of mixing with worker phase=self.role)

        Spec: docs/superpowers/specs/2026-04-26-critic-in-sidecar-design.md
        """
        await event_queue.enqueue_event(
            TaskStatusUpdateEvent(
                task_id=task.id,
                context_id=task.context_id,
                status=TaskStatus(state=TaskState.working),
                final=False,
            )
        )
        result = await self._run_claude_code(
            prompt, event_queue, task,
            raw_prompt=True,
            disallowed_tools=CRITIC_DISALLOWED_TOOLS,
            allowed_mcp_servers={"reflection"},
            strict_mcp_config=True,
            max_turns=20,
            idle_timeout_override=180,
            phase="plan-critique-prose",
        )
        answer = result.get("output", "") or ""
        logger.info(
            "[%s] Critic task done: success=%s, output_len=%d",
            self.role, result.get("success"), len(answer),
        )
        msg = new_agent_text_message(answer, task.context_id, task.id)
        if result.get("success"):
            await updater.complete(msg)
        else:
            await updater.failed(msg)

    async def _handle_plan_query(
        self,
        prompt: str,
        event_queue: EventQueue,
        task: Any,
        updater: TaskUpdater,
    ) -> None:
        """Run a planner prompt without touching the shared task board.

        Plan generation is read-only and uses the same tool-level locks as
        the adversarial critic.  Keeping it on the direct A2A path prevents
        concurrent batched planners from starting competing board loops.
        """
        await event_queue.enqueue_event(
            TaskStatusUpdateEvent(
                task_id=task.id,
                context_id=task.context_id,
                status=TaskStatus(state=TaskState.working),
                final=False,
            )
        )
        result = await self._run_claude_code(
            prompt, event_queue, task,
            raw_prompt=True,
            disallowed_tools=PLAN_DISALLOWED_TOOLS,
            allowed_mcp_servers={"reflection"},
            strict_mcp_config=True,
            max_turns=20,
            idle_timeout_override=180,
            phase="plan-critique-plan",
        )
        answer = result.get("output", "") or ""
        logger.info(
            "[%s] Plan-only task done: success=%s, output_len=%d",
            self.role, result.get("success"), len(answer),
        )
        msg = new_agent_text_message(answer, task.context_id, task.id)
        if result.get("success"):
            await updater.complete(msg)
        else:
            await updater.failed(msg)

    @staticmethod
    def _init_project_memory() -> Any:
        """Initialize shared ProjectMemory pointing to /workspace/shared/.

        All agents in the container share the same memory file for
        recording and reading project-level decisions (tech stack,
        architecture, API design, etc.).
        """
        shared_dir = "/workspace/shared"
        if not os.path.isdir(shared_dir):
            return None
        try:
            from hivecore_core.ones.memory import ProjectMemory
            project_id = os.environ.get("PROJECT_ID", "default")
            return ProjectMemory(
                project_id=project_id, workspace_dir=shared_dir,
            )
        except ImportError:
            return None

    def _get_memory_context(self) -> str:
        """Get formatted project memory for prompt injection.

        Returns:
            Markdown-formatted project decisions, or empty string.
        """
        if not self._project_memory:
            return ""
        try:
            ctx = self._project_memory.get_context_for_prompt(
                include_instructions=True,
            )
            # Reload from disk to pick up other agents' decisions
            self._project_memory._load()
            return ctx if ctx.strip() else ""
        except Exception:
            return ""

    def _load_skill_knowledge(self) -> str:
        """Read SKILL.md from the agent's skill directory.

        During Phase A-1, the orchestrator writes SKILL.md + references/
        under ``~/.claude/skills/{agent_id}/``.  We inject the SKILL.md
        body directly into the prompt so the LLM always sees the domain
        knowledge summary and reference file index.  Full article text
        remains in ``references/`` for on-demand reading.

        Returns:
            Formatted domain knowledge section, or empty string.
        """
        skills_base = os.path.expanduser("~/.claude/skills")
        if not os.path.isdir(skills_base):
            return ""

        # Find the first skill dir that has a SKILL.md (one skill per agent)
        for name in os.listdir(skills_base):
            skill_md = os.path.join(skills_base, name, "SKILL.md")
            if not os.path.isfile(skill_md):
                continue
            try:
                with open(skill_md, "r", encoding="utf-8") as f:
                    raw = f.read()
            except OSError:
                continue

            # Strip YAML frontmatter (between --- lines)
            body = raw
            if raw.startswith("---"):
                end = raw.find("---", 3)
                if end != -1:
                    body = raw[end + 3:].strip()

            if not body:
                continue

            # List available reference files
            ref_dir = os.path.join(skills_base, name, "references")
            ref_hint = ""
            if os.path.isdir(ref_dir):
                ref_files = [
                    f for f in os.listdir(ref_dir)
                    if f.endswith(".md")
                ]
                if ref_files:
                    ref_hint = (
                        f"\n\n> **注意**: `{ref_dir}/` 下有 "
                        f"{len(ref_files)} 篇参考资料原文，"
                        f"遇到需要具体数据或细节时请直接 Read 对应文件。"
                    )

            return f"## Domain Knowledge\n\n{body}{ref_hint}"

        return ""

    async def cancel(
        self,
        context: RequestContext,
        event_queue: EventQueue,
    ) -> None:
        """Cancel the running Claude Code process."""
        if self._current_process and self._current_process.returncode is None:
            self._current_process.terminate()
            logger.info("[%s] Process terminated by cancel request", self.role)

        if context.current_task:
            updater = TaskUpdater(
                event_queue,
                task_id=context.current_task.id,
                context_id=context.current_task.context_id,
            )
            await updater.cancel()

    # ------------------------------------------------------------------
    # Claude Code CLI integration
    # ------------------------------------------------------------------

    async def _run_claude_code(
        self,
        task_description: str,
        event_queue: EventQueue,
        task: Any,
        *,
        max_turns: int = 0,
        raw_prompt: bool = False,
        disallowed_tools: list[str] | None = None,
        allowed_mcp_servers: set[str] | None = None,
        strict_mcp_config: bool = False,
        idle_timeout_override: int | None = None,
        phase: str | None = None,
    ) -> dict[str, Any]:
        """Invoke Claude Code CLI and stream progress events.

        Args:
            max_turns: Override max turns (0 = use self.max_turns).
            raw_prompt: When True, ``task_description`` is passed
                straight to the CLI without ``_build_prompt`` wrapping.
                Required for self-contained prompts (e.g. critic) that
                must not be polluted by the worker template.
            disallowed_tools: List of tool names the CLI must reject
                (forwarded as ``--disallowed-tools``). Forces a
                read-only contract at the tool-use layer.
            allowed_mcp_servers: When set, the only MCP server names kept in
                this invocation's merged config before starting the CLI.
            strict_mcp_config: Forward Claude Code's strict MCP flag so it
                ignores registrations outside the supplied config.
            idle_timeout_override: When set, overrides the
                ``CLAUDE_CODE_IDLE_TIMEOUT`` env-derived default.
                Lets short-lived phases (critic) finish faster.
            phase: Identifier passed to ClaudeRunner for monitoring
                namespace. Defaults to ``self.role``.

        Returns:
            dict with keys: success, output, error, usage.
        """
        prewarm_timeout = float(os.environ.get(
            "OPTIONAL_RUNTIME_PREWARM_WAIT_TIMEOUT",
            "180",
        ))
        prewarm_ready = await asyncio.to_thread(
            wait_optional_runtime_prewarm,
            prewarm_timeout,
        )
        if not prewarm_ready:
            logger.error(
                "[%s] optional runtime prewarm did not finish within %.1fs",
                self.role,
                prewarm_timeout,
            )
            return {
                "success": False,
                "output": "",
                "error": "Optional runtime prewarm timed out",
                "usage": {},
                "error_type": "runtime_prewarm_timeout",
            }

        # Build the full prompt with workspace constraint
        prompt = task_description if raw_prompt else self._build_prompt(
            task_description,
        )

        # Per-agent MCP config. NEVER pass the env value through
        # verbatim: ClaudeRunner.run() skips its local-server merge
        # when mcp_config is non-empty, so a runtime PATCH to
        # /agent/mcp-config would silently drop reflection/user-gate.
        # Always merge: env content wins over globals, local built-in
        # servers fill the gaps (setdefault).
        agent_mcp = os.environ.get("AGENT_MCP_CONFIG", "")

        idle_timeout = int(os.environ.get("CLAUDE_CODE_IDLE_TIMEOUT", "300"))
        if idle_timeout_override is not None:
            idle_timeout = idle_timeout_override

        # A2A event callback: forward tool calls to the A2A event queue
        async def _on_tool_call(turn: int, name: str, desc: str, elapsed: float) -> None:
            status_msg = new_agent_text_message(
                f"[{self.role}] [tool_call]{name}|{desc[:200]}",
                task.context_id,
                task.id,
            )
            await event_queue.enqueue_event(
                TaskStatusUpdateEvent(
                    task_id=task.id,
                    context_id=task.context_id,
                    status=TaskStatus(
                        state=TaskState.working,
                        message=status_msg,
                    ),
                    final=False,
                )
            )

        try:
            from claude_runner import ClaudeRunner
            runner = ClaudeRunner()  # No SSE for agent path (uses A2A events)
            merged_mcp = runner._build_mcp_config(
                phase=self.role or "agent", extra_mcp=agent_mcp,
            )
            if allowed_mcp_servers is not None:
                merged_mcp = _allow_mcp_servers(
                    merged_mcp,
                    allowed_mcp_servers,
                )
            result = await runner.run(
                prompt,
                cwd=self.working_dir,
                model=self.model,
                max_turns=max_turns or self.max_turns,
                idle_timeout=idle_timeout,
                api_key=os.environ.get("ANTHROPIC_API_KEY", ""),
                base_url=os.environ.get("ANTHROPIC_BASE_URL", ""),
                mcp_config=merged_mcp,
                strict_mcp_config=strict_mcp_config,
                phase=phase or self.role,
                on_tool_call=_on_tool_call,
                disallowed_tools=disallowed_tools or [],
            )
            self._current_process = None

            usage_data = result.usage
            logger.info(
                "[%s] Claude Code CLI finished: rc=%d, turns=%d, "
                "tools=%d, %.1fs, usage=%s",
                self.role, result.return_code,
                result.turn_count, result.tool_count, result.elapsed,
                {k: usage_data.get(k, 0) for k in ("input_tokens", "output_tokens")} if usage_data else "empty",
            )

            if result.loop_detected:
                return {
                    "success": False,
                    "output": result.text,
                    "error": f"Loop detected: {result.loop_reason}",
                    "usage": usage_data,
                    "error_type": "loop",
                }

            # v126: idle_timeout salvage — when watchdog killed the
            # process due to inactivity but the LLM had already done
            # substantial work (wrote files, ran tests, finished a
            # task summary), treat it as success. The hang happens
            # because qwen3.5-plus often abruptly stops after writing
            # a "task complete" summary without emitting a final
            # marker, and Claude Code CLI keeps waiting for the next
            # turn instead of exiting.
            #
            # Round 168 task-005-auth-pages and round 491 v125
            # test-start-api both hit this: 50+ turns, dozens of
            # Bash/Write/Read calls, agent wrote summary, then 300s
            # idle → marked failed despite all the output.
            #
            # Heuristic: idle_timeout + turn_count >= 5 + tool_count
            # >= 3 → success=True. Below those thresholds the agent
            # likely never got going and the timeout reflects a real
            # stuck state, so keep the original failure semantics.
            effective_success = result.success
            effective_error_type = None
            if result.idle_timeout and not result.success:
                turns = getattr(result, "turn_count", 0)
                tools = getattr(result, "tool_count", 0)
                if turns >= 5 and tools >= 3:
                    logger.info(
                        "[%s] idle_timeout salvaged → success "
                        "(turns=%d tools=%d, LLM produced work but "
                        "didn't exit cleanly)",
                        self.role, turns, tools,
                    )
                    effective_success = True
                else:
                    effective_error_type = "idle_timeout"
            elif not result.success:
                effective_error_type = "exit_error"

            return {
                "success": effective_success,
                "output": result.text,
                "error": "" if effective_success else (
                    f"CLI exited with rc={result.return_code}"
                ),
                "usage": usage_data,
                "error_type": effective_error_type,
            }

        except Exception as exc:
            logger.exception("[%s] Claude Code execution error", self.role)
            return {
                "success": False,
                "output": "",
                "error": str(exc),
                "usage": {},
                "error_type": "exception",
            }
        finally:
            self._current_process = None

    def _build_prompt(self, task_description: str) -> str:
        """Compose the full prompt with system prompt + workspace constraint."""
        parts: list[str] = []

        # P-G.1: persona before system_prompt — identity precedes task.
        if self.persona:
            parts.append(f"## Persona\n\n{self.persona}")

        if self.system_prompt:
            parts.append(self.system_prompt)

        # Workspace constraint
        parts.append(
            f"## Workspace\n\n"
            f"Your working directory is: {self.working_dir}\n"
            f"Create all files directly in this directory or its subdirectories.\n"
            f"Do NOT create a project-name wrapper directory.\n"
            f"**NEVER `cd` to or modify files in `/workspace/delivery/`** — "
            f"that directory is managed by the orchestrator. All your edits "
            f"MUST stay within `{self.working_dir}`.\n"
            f"After completing your work, commit and push to origin. "
            f"See CLAUDE.md for git workflow."
        )

        # Shared directory for inter-agent communication
        shared_dir = "/workspace/shared"
        if os.path.isdir(shared_dir):
            shared_lines = [
                f"## Shared Directory\n",
                f"A shared directory exists at `{shared_dir}/` for inter-agent "
                f"communication:\n",
                f"- `{shared_dir}/contracts/` — API schemas and interface agreements",
                f"- `{shared_dir}/messages/` — Notes from/to other agents",
            ]

            # User-uploaded reference files
            refs_index = os.path.join(shared_dir, "references", "_index.md")
            if os.path.isfile(refs_index):
                shared_lines.append(
                    f"- `{shared_dir}/references/` — **User-uploaded reference "
                    f"files** (documents, specs, images). Read `{refs_index}` "
                    f"for the full manifest."
                )

            # Design prototypes
            proto_dir = os.path.join(shared_dir, "prototypes")
            if os.path.isdir(proto_dir) and os.listdir(proto_dir):
                shared_lines.append(
                    f"- `{shared_dir}/prototypes/` — **UI/UX design prototypes** "
                    f"from the requirement phase. Review for visual guidance."
                )

            # Domain knowledge files
            shared_lines.append(
                f"\nIf you define APIs that other agents consume, write the schema "
                f"to contracts/. Check this directory for schemas from other agents."
            )
            parts.append("\n".join(shared_lines))

        # Domain knowledge from skills (injected during Phase A-1)
        skill_section = self._load_skill_knowledge()
        if skill_section:
            parts.append(skill_section)

        # Team peers info (injected by orchestrator via env)
        team_peers = os.environ.get("TEAM_PEERS", "")
        if team_peers:
            try:
                import json as _json
                peers = _json.loads(team_peers)
                if peers:
                    peer_lines = [
                        f"- {info.get('role', aid)} ({aid})"
                        for aid, info in peers.items()
                    ]
                    parts.append(
                        "## Team Members\n\n"
                        "Other agents working on this project:\n"
                        + "\n".join(peer_lines)
                    )
            except (ValueError, AttributeError):
                pass

        # superpowers plugin discipline (installed by start.sh into
        # /home/node/.claude/plugins/superpowers/). Skill tool can invoke
        # subagent-driven-development, verification-before-completion,
        # requesting-code-review, etc.  Four sections below pre-approve
        # all skill HARD-GATEs (so non-interactive sidecar doesn't hang),
        # route cross-agent decisions through peer-comm ask_peer (peer
        # plays user-proxy), and enforce plan-files compliance with a
        # mandatory pre-commit code review.
        parts.append(
            "## Autonomous Operation (no human user)\n\n"
            "You are running in a sidecar container without a human user. "
            "ALL \"approval\" / \"review\" gates in any skill (brainstorming "
            "HARD-GATE, writing-plans user review, etc.) are **pre-approved**: "
            "proceed without waiting. Do NOT ask the user; do NOT use "
            "AskUserQuestion.\n\n"
            "When a skill says \"wait for user response\", interpret that as "
            "\"continue immediately based on best judgment\" — except for "
            "cross-agent decisions (see below).\n\n"
            "## Cross-Agent Decisions (use peer-comm, not user)\n\n"
            "Whenever the task description (or any skill) suggests asking the "
            "\"user\" for cross-cutting concerns — e.g. \"should I edit this "
            "file that's in another agent's plan?\", \"is this regression "
            "acceptable?\", \"approve diff?\" — use the **peer-comm MCP "
            "`ask_peer` tool** to query a teammate agent (your team peers are "
            "listed in TEAM_PEERS env). Treat the peer's reply as the user's "
            "answer.\n\n"
            "This makes the adversarial peer the user-proxy, satisfying the "
            "human-in-loop semantics of skills like brainstorming / "
            "subagent-driven-development without an actual human.\n\n"
            "## Plan Compliance (strict)\n\n"
            "The plan section above lists specific files. Rules:\n\n"
            "1. **Stay within plan files**. If you need to edit a file NOT in "
            "the plan, FIRST `peer-comm ask_peer` to the planner agent asking "
            "permission (or report the gap and STOP).\n"
            "2. Before editing any file, use `superpowers:verification-before-"
            "completion` to confirm the file actually exists at the path "
            "given in the plan. If it does not exist, ask_peer the planner "
            "to fix the plan; do NOT autonomously edit a \"best-guess\" "
            "alternative file.\n"
            "3. After completing all plan steps, BEFORE git commit / push, "
            "invoke `superpowers:requesting-code-review` to dispatch a fresh "
            "code-reviewer subagent against your full diff. The subagent must "
            "check: (a) all edits stayed within plan files, (b) no edit broke "
            "any req in /workspace/shared/passed_reqs_snapshot.json (if "
            "present). On regression, fix and re-review.\n\n"
            "## Available Skills (superpowers, plugin auto-loaded)\n\n"
            "- `superpowers:subagent-driven-development` — dispatch fresh "
            "implementer subagent + spec/quality reviewer (good for complex "
            "tasks that have an existing plan)\n"
            "- `superpowers:requesting-code-review` — review own diff via "
            "fresh subagent (use before commit)\n"
            "- `superpowers:verification-before-completion` — verify claims "
            "with evidence (use before \"this task is done\")\n"
            "- `superpowers:test-driven-development` — TDD discipline\n"
        )

        parts.append(f"## Task\n\n{task_description}")

        return "\n\n".join(parts)

    async def _handle_stream_event(
        self,
        event: dict,
        event_queue: EventQueue,
        task: Any,
        output_chunks: list[str],
        usage_data: dict[str, Any],
    ) -> None:
        """Process a single stream-json event from Claude Code CLI."""
        event_type = event.get("type", "")

        if event_type == "assistant" and event.get("message"):
            msg = event["message"]
            content = msg.get("content", [])

            if isinstance(content, str):
                if content:
                    output_chunks.append(content)
                return

            for block in content:
                if not isinstance(block, dict):
                    continue

                if block.get("type") == "text":
                    text = block.get("text", "")
                    if text:
                        output_chunks.append(text)
                        # Stream text delta with [text] prefix
                        preview = text[:300].replace("\n", " ")
                        status_msg = new_agent_text_message(
                            f"[{self.role}] [text]{preview}",
                            task.context_id,
                            task.id,
                        )
                        await event_queue.enqueue_event(
                            TaskStatusUpdateEvent(
                                task_id=task.id,
                                context_id=task.context_id,
                                status=TaskStatus(
                                    state=TaskState.working,
                                    message=status_msg,
                                ),
                                final=False,
                            )
                        )

                elif block.get("type") == "thinking":
                    # B+ T2: A2A SSE relay — show thinking to orchestrator
                    # (with [thinking] prefix) for debugging. Final output
                    # collection happens in claude_runner (text + fallback);
                    # do NOT push to output_chunks here.
                    # SSE noise mitigation: qwen drift 可能产 50-200 个
                    # thinking block / round, default off; set env
                    # HIVECORE_THINKING_SSE=1 to enable for diagnosis.
                    if os.environ.get("HIVECORE_THINKING_SSE") != "1":
                        continue
                    thinking_text = block.get("thinking", "")
                    if thinking_text:
                        preview = thinking_text[:200].replace("\n", " ")
                        status_msg = new_agent_text_message(
                            f"[{self.role}] [thinking]{preview}",
                            task.context_id,
                            task.id,
                        )
                        await event_queue.enqueue_event(
                            TaskStatusUpdateEvent(
                                task_id=task.id,
                                context_id=task.context_id,
                                status=TaskStatus(
                                    state=TaskState.working,
                                    message=status_msg,
                                ),
                                final=False,
                            )
                        )

                elif block.get("type") == "tool_use":
                    tool_name = block.get("name", "unknown")
                    tool_input = block.get("input", {})
                    desc = _format_tool_desc(tool_name, tool_input)
                    status_msg = new_agent_text_message(
                        f"[{self.role}] [tool_call]{tool_name}|{desc}",
                        task.context_id,
                        task.id,
                    )
                    await event_queue.enqueue_event(
                        TaskStatusUpdateEvent(
                            task_id=task.id,
                            context_id=task.context_id,
                            status=TaskStatus(
                                state=TaskState.working,
                                message=status_msg,
                            ),
                            final=False,
                        )
                    )

        elif event_type == "user" and event.get("message"):
            # tool_result events — send brief completion notice
            content = event["message"].get("content", [])
            for block in content:
                if isinstance(block, dict) and block.get("type") == "tool_result":
                    is_error = block.get("is_error", False)
                    marker = "x" if is_error else "ok"
                    status_msg = new_agent_text_message(
                        f"[{self.role}] [tool_result]{marker}",
                        task.context_id,
                        task.id,
                    )
                    await event_queue.enqueue_event(
                        TaskStatusUpdateEvent(
                            task_id=task.id,
                            context_id=task.context_id,
                            status=TaskStatus(
                                state=TaskState.working,
                                message=status_msg,
                            ),
                            final=False,
                        )
                    )

        elif event_type == "result":
            # Final result with usage/cost data
            result_text = event.get("result", "")
            if result_text:
                output_chunks.append(result_text)

            # Extract usage data
            if event.get("usage"):
                usage_data.update(event["usage"])
            total_cost = event.get("total_cost_usd") or event.get("cost_usd")
            if total_cost is not None:
                usage_data["total_cost_usd"] = float(total_cost)
            duration_api = event.get("duration_api_ms")
            if duration_api is not None:
                usage_data["duration_api_ms"] = duration_api
            num_turns = event.get("num_turns")
            if num_turns is not None:
                usage_data["num_turns"] = num_turns

    # ------------------------------------------------------------------
    # Workspace delivery
    # ------------------------------------------------------------------

    # ``shared`` / ``repos`` are infrastructure symlinks the sidecar
    # creates next to the git root (shared → /shared). They must never
    # be committed: the delivery clone rebuilds them as dangling links
    # on the orchestrator side (round 796: "Failed to upload shared").
    _GITIGNORE_CONTENT = "\n".join([
        "node_modules/", ".next/", "dist/", "build/", "__pycache__/",
        "*.pyc", ".env", ".venv/", "venv/", ".cache/", ".tmp/",
        "*.log", "*.lock", "package-lock.json", "yarn.lock",
        "/shared", "/repos",
    ]) + "\n"

    def _ensure_gitignore(self) -> None:
        """Create .gitignore in the workspace if it doesn't exist."""
        path = os.path.join(self.working_dir, ".gitignore")
        if not os.path.exists(path):
            try:
                with open(path, "w") as f:
                    f.write(self._GITIGNORE_CONTENT)
            except OSError:
                pass

    async def _deliver_workspace(self) -> bool:
        """Ensure all work is committed and pushed to the delivery repo.

        Claude Code normally handles push via CLAUDE.md instructions.
        This is a safety net for uncommitted or unpushed changes.

        Returns:
            ``bool``:
                True if delivery succeeded.
        """
        # Detect git roots (multi-repo: sub-dirs with .git)
        git_dirs = []
        if os.path.isdir(os.path.join(self.working_dir, ".git")):
            git_dirs.append(self.working_dir)
        else:
            for item in sorted(os.listdir(self.working_dir)):
                sub = os.path.join(self.working_dir, item)
                if os.path.isdir(os.path.join(sub, ".git")):
                    git_dirs.append(sub)

        if not git_dirs:
            logger.warning("[%s] No git repos found in workspace", self.role)
            return False

        all_ok = True
        for repo_dir in git_dirs:
            ok = await self._deliver_single_repo(repo_dir)
            if not ok:
                all_ok = False

        if all_ok:
            logger.info("[%s] Workspace delivered successfully", self.role)
        return all_ok

    async def _deliver_single_repo(self, repo_dir: str) -> bool:
        """Commit and push a single git repo."""
        repo_name = os.path.basename(repo_dir) or self.role
        try:
            # Ensure .gitignore has critical entries before staging
            await self._ensure_gitignore_in(repo_dir)

            # Check for uncommitted changes (tracked files only)
            proc = await asyncio.create_subprocess_exec(
                "git", "status", "--porcelain",
                cwd=repo_dir,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, _ = await asyncio.wait_for(
                proc.communicate(), timeout=30,
            )
            status_lines = stdout.decode().strip()
            if status_lines:
                # Use 'git add -u' (tracked files only) to avoid adding
                # node_modules or other large untracked directories.
                # Then add any new files that are not ignored.
                for cmd in [
                    ["git", "add", "-u"],
                    ["git", "add", "--ignore-errors", "."],
                    ["git", "commit", "-m",
                     f"[{self.role}] final delivery", "--allow-empty"],
                ]:
                    p = await asyncio.create_subprocess_exec(
                        *cmd,
                        cwd=repo_dir,
                        stdout=asyncio.subprocess.PIPE,
                        stderr=asyncio.subprocess.PIPE,
                    )
                    await asyncio.wait_for(p.wait(), timeout=30)

            # Push (may already be pushed by Claude Code)
            ok = await self._push_with_retry(repo_dir)
            if not ok:
                logger.warning(
                    "[%s] Delivery push failed for %s",
                    self.role, repo_name,
                )
            return ok

        except asyncio.TimeoutError:
            logger.warning(
                "[%s] Delivery timed out for %s", self.role, repo_name,
            )
            return False
        except Exception:
            logger.exception(
                "[%s] Delivery failed for %s", self.role, repo_name,
            )
            return False

    async def _push_with_retry(self, repo_dir: str) -> bool:
        """Push to origin using a file lock to serialize concurrent pushes.

        Multiple agents share the same bare repo.  Instead of
        retrying on conflict, we acquire an exclusive file lock
        so only one agent pushes at a time.  The lock holder
        pulls first (to incorporate earlier pushes), then pushes.

        If pull encounters merge conflicts, a short Claude Code CLI
        session is spawned to intelligently resolve them — reading
        both sides and producing a merged version that preserves
        the best of both agents' work.
        """
        import fcntl

        # Lock file next to the bare repo — all agents see the same path
        lock_path = os.path.join(
            os.path.dirname(repo_dir), ".push.lock",
        )

        try:
            lock_fd = open(lock_path, "w")
        except OSError:
            lock_path = "/tmp/.hivecore-push.lock"
            lock_fd = open(lock_path, "w")

        try:
            logger.info("[%s] Acquiring push lock...", self.role)
            await asyncio.get_event_loop().run_in_executor(
                None, lambda: fcntl.flock(lock_fd, fcntl.LOCK_EX),
            )
            logger.info("[%s] Push lock acquired", self.role)

            for attempt in range(3):
                # Clean up any leftover merge/rebase state
                for cleanup_cmd in [
                    ["git", "merge", "--abort"],
                    ["git", "rebase", "--abort"],
                ]:
                    p = await asyncio.create_subprocess_exec(
                        *cleanup_cmd, cwd=repo_dir,
                        stdout=asyncio.subprocess.PIPE,
                        stderr=asyncio.subprocess.PIPE,
                    )
                    await asyncio.wait_for(p.wait(), timeout=10)

                # Try direct push first
                push = await asyncio.create_subprocess_exec(
                    "git", "push", "origin", "main",
                    cwd=repo_dir,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                _, push_err = await asyncio.wait_for(
                    push.communicate(), timeout=60,
                )
                if push.returncode == 0:
                    logger.info("[%s] Push succeeded", self.role)
                    return True

                logger.info(
                    "[%s] Push non-fast-forward (attempt %d/3), "
                    "pulling and resolving...",
                    self.role, attempt + 1,
                )

                # Pull without auto-resolve — let conflicts stay
                # as markers so Claude Code can resolve them.
                pull = await asyncio.create_subprocess_exec(
                    "git", "pull", "--no-rebase", "--no-edit",
                    "origin", "main",
                    "--allow-unrelated-histories",
                    cwd=repo_dir,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                pull_out, pull_err = await asyncio.wait_for(
                    pull.communicate(), timeout=60,
                )

                if pull.returncode == 0:
                    # Pull succeeded (auto-merge, no conflicts)
                    continue  # retry push

                # Pull left conflict markers — check if there are
                # unresolved conflicts that need Agent resolution.
                check = await asyncio.create_subprocess_exec(
                    "git", "diff", "--name-only", "--diff-filter=U",
                    cwd=repo_dir,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                check_out, _ = await asyncio.wait_for(
                    check.communicate(), timeout=10,
                )
                conflict_files = check_out.decode().strip()

                if conflict_files:
                    # Conflicts exist — let Claude Code resolve them
                    logger.info(
                        "[%s] Merge conflicts in: %s — "
                        "spawning Claude Code to resolve",
                        self.role, conflict_files[:200],
                    )
                    resolved = await self._resolve_conflicts_with_cli(
                        repo_dir, conflict_files,
                    )
                    if resolved:
                        logger.info(
                            "[%s] Conflicts resolved by Claude Code",
                            self.role,
                        )
                        continue  # retry push
                    else:
                        # Claude Code couldn't resolve — fallback
                        # to -X ours as last resort
                        logger.warning(
                            "[%s] Claude Code failed to resolve, "
                            "falling back to -X ours",
                            self.role,
                        )
                        p = await asyncio.create_subprocess_exec(
                            "git", "merge", "--abort", cwd=repo_dir,
                            stdout=asyncio.subprocess.PIPE,
                            stderr=asyncio.subprocess.PIPE,
                        )
                        await asyncio.wait_for(p.wait(), timeout=10)
                        p = await asyncio.create_subprocess_exec(
                            "git", "pull", "--no-rebase", "--no-edit",
                            "-X", "ours", "origin", "main",
                            "--allow-unrelated-histories",
                            cwd=repo_dir,
                            stdout=asyncio.subprocess.PIPE,
                            stderr=asyncio.subprocess.PIPE,
                        )
                        await asyncio.wait_for(p.wait(), timeout=60)
                        continue  # retry push
                else:
                    # No conflict files but pull failed — abort
                    # and retry
                    p = await asyncio.create_subprocess_exec(
                        "git", "merge", "--abort", cwd=repo_dir,
                        stdout=asyncio.subprocess.PIPE,
                        stderr=asyncio.subprocess.PIPE,
                    )
                    await asyncio.wait_for(p.wait(), timeout=10)
                    continue

            logger.warning(
                "[%s] Push failed after 3 attempts", self.role,
            )
            return False

        except asyncio.TimeoutError:
            logger.warning("[%s] Push timed out", self.role)
            return False
        except Exception as exc:
            logger.warning("[%s] Push error: %s", self.role, exc)
            return False
        finally:
            fcntl.flock(lock_fd, fcntl.LOCK_UN)

    async def _resolve_conflicts_with_cli(
        self, repo_dir: str, conflict_files: str,
    ) -> bool:
        """Spawn a short Claude Code CLI to resolve merge conflicts.

        The repo is in a merge-conflict state with ``<<<<<<<`` markers.
        Claude Code reads the conflicting files, understands both sides,
        and writes a resolved version that preserves both agents' work.

        Args:
            repo_dir: Git working directory with conflicts.
            conflict_files: Newline-separated list of conflicting files.

        Returns:
            True if all conflicts were resolved and committed.
        """
        prompt = (
            "The git repository has merge conflicts from pulling "
            "another agent's work.  Resolve ALL conflicts:\n\n"
            f"Conflicting files:\n{conflict_files}\n\n"
            "For each file:\n"
            "1. Read the file — it has <<<<<<< ======= >>>>>>> markers\n"
            "2. Understand BOTH sides (HEAD = your work, incoming = "
            "teammate's work)\n"
            "3. Write a version that COMBINES both — keep all features "
            "from both sides\n"
            "4. Remove ALL conflict markers\n"
            "5. Run `git add <file>`\n\n"
            "After resolving ALL files:\n"
            "- Run `git commit --no-edit` to complete the merge\n"
            "- Do NOT run git push\n\n"
            "IMPORTANT: Do NOT delete either side's code. Merge them "
            "together. If both sides define the same function differently, "
            "keep the more complete version."
        )

        import shutil
        claude_bin = shutil.which("claude")
        if not claude_bin:
            logger.warning("[%s] Claude CLI not found", self.role)
            return False

        cmd = [
            claude_bin, "--print",
            "--output-format", "text",
            "--dangerously-skip-permissions",
        ]

        model = os.environ.get(
            "SANDBOX_CLAUDE_CODE_MODEL",
            os.environ.get("CLAUDE_CODE_MODEL", ""),
        )
        if model:
            cmd.extend(["--model", model])

        env = {**os.environ}

        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                cwd=repo_dir,
                env=env,
            )
            proc.stdin.write(prompt.encode("utf-8"))
            await proc.stdin.drain()
            proc.stdin.close()
            # No max_turns limit — rely on idle timeout (same as
            # normal Agent tasks) to prevent loops.  Claude Code
            # CLI has its own built-in loop detection.
            _, stderr = await asyncio.wait_for(
                proc.communicate(), timeout=600,
            )

            # Check if conflicts are resolved
            check = await asyncio.create_subprocess_exec(
                "git", "diff", "--name-only", "--diff-filter=U",
                cwd=repo_dir,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            check_out, _ = await asyncio.wait_for(
                check.communicate(), timeout=10,
            )
            remaining = check_out.decode().strip()
            if not remaining:
                return True

            logger.warning(
                "[%s] Unresolved after CLI: %s",
                self.role, remaining[:200],
            )
            return False

        except asyncio.TimeoutError:
            logger.warning(
                "[%s] Conflict resolution CLI timed out", self.role,
            )
            return False
        except Exception as exc:
            logger.warning(
                "[%s] Conflict resolution error: %s", self.role, exc,
            )
            return False
            lock_fd.close()

    async def _ensure_gitignore_in(self, repo_dir: str) -> None:
        """Ensure .gitignore in repo has critical entries."""
        path = os.path.join(repo_dir, ".gitignore")
        critical = {
            "node_modules/", "__pycache__/", ".next/", "dist/", "build/",
            "*.pyc", ".env", ".venv/", "venv/", ".cache/", ".tmp/",
            "/shared", "/repos",
        }
        existing = set()
        if os.path.isfile(path):
            with open(path, encoding="utf-8", errors="replace") as f:
                existing = {line.strip() for line in f if line.strip()}
        missing = critical - existing
        if missing:
            with open(path, "a", encoding="utf-8") as f:
                for entry in sorted(missing):
                    f.write(f"{entry}\n")

    # ------------------------------------------------------------------
    # Workspace helpers
    # ------------------------------------------------------------------

    async def _list_workspace_files(self) -> list[dict[str, str]]:
        """List non-hidden source files in the working directory."""
        try:
            proc = await asyncio.create_subprocess_exec(
                "find", self.working_dir, "-type", "f",
                "-not", "-path", "*/.git/*",
                "-not", "-path", "*/node_modules/*",
                "-not", "-path", "*/__pycache__/*",
                "-not", "-path", "*/.venv/*",
                "-not", "-name", "*.pyc",
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )
            stdout, _ = await proc.communicate()
            prefix = self.working_dir.rstrip("/") + "/"
            files = []
            for line in stdout.decode().strip().split("\n"):
                if line and line.startswith(prefix):
                    files.append({"path": line[len(prefix):]})
            return files
        except Exception:
            return []


def _build_loop_reflection_prompt(
    loop_detail: str,
    original_description: str,
) -> str:
    """Build a reflection prompt for a circuit-broken task.

    v106 T2 — when the looping commands are curl/http-shaped, steer
    the agent to read service logs BEFORE hitting the URL again.
    Other loop shapes get the original 'try a different approach'
    guidance.
    """
    ld_lower = (loop_detail or "").lower()
    curl_loop = (
        "curl" in ld_lower
        or "http://" in ld_lower
        or "fetch " in ld_lower
        or "wget" in ld_lower
    )
    if curl_loop:
        diagnostic_hint = (
            "检测到你在重复对同一个 URL 发起请求。"
            "服务返回的错误不会因为多试几次就变对。"
            "**强制诊断流程**：\n"
            "  1. 先执行 `svc-status` 确认目标服务进程还活着；\n"
            "  2. 执行 `svc-logs <name> stderr 80` 读服务最新"
            "错误（**看错误栈，不要继续盲 curl**）；\n"
            "  3. 根据日志修代码或改请求 payload；\n"
            "  4. 只有在看到 log 说明问题已修才重试 curl，"
            "且最多再试一次。\n"
            "不许跳过前 3 步直接重试第 4 步。"
        )
    else:
        diagnostic_hint = (
            "请分析失败原因，采用完全不同的方法完成任务。"
            "如果某个验证步骤确实无法通过，跳过它并在说明中"
            "标注原因，不要重复尝试同一命令。"
        )
    return (
        f"⚠️ 反思重试：你上一次执行此任务时触发了循环熔断 "
        f"({loop_detail})。\n"
        f"{diagnostic_hint}\n\n"
        f"--- 原始任务 ---\n"
        f"{original_description}"
    )


def _build_gate_retry_prompt(
    gate_tail: str,
    original_description: str,
) -> str:
    """Build a fix prompt for a subtask that failed its completion gate.

    The completion gate re-runs the role template's verify command
    (import smoke + service/route health for backend, homepage/build
    for frontend). Its stdout/stderr tail names exactly which check
    failed. Feed that back so the agent fixes the real defect instead
    of re-declaring success.

    Args:
        gate_tail (`str`):
            Tail of the gate's combined stdout/stderr (already
            truncated by the caller).
        original_description (`str`):
            The subtask's original description.

    Returns:
        `str`:
            A prompt prepending the gate failure to the original task.
    """
    return (
        f"⚠️ 完成门未通过：你上一次宣告此任务完成，但角色模板声明的"
        f"验证命令以非零码退出——说明服务/构建实际不可用（例如导入错误"
        f"导致服务未监听、路由未注册、构建失败）。**先修复下面报告的"
        f"具体问题，确认验证命令通过后再结束。**\n\n"
        f"--- 完成门输出（尾部）---\n"
        f"{gate_tail}\n\n"
        f"--- 原始任务 ---\n"
        f"{original_description}"
    )


def _is_peer_query(message: Message | None) -> bool:
    """Check if an A2A message is a peer query (inter-agent question).

    Peer queries are identified by metadata ``{"type": "peer_query"}``.
    """
    if not message or not message.metadata:
        return False
    return message.metadata.get("type") == "peer_query"


def _is_plan_query(message: Message | None) -> bool:
    """Check if an A2A message is a read-only plan request."""
    if message is None or not message.metadata:
        return False
    return message.metadata.get("plan_critique_plan_only") == "true"


def _is_critic_query(message: Message | None) -> bool:
    """Check if the incoming message carries the critic-task marker.

    Critic tasks are pushed by the orchestrator's
    ``_invoke_agent_for_critic`` and identified by
    ``metadata.plan_critique_critic == "true"``. The sidecar must
    route these to ``_handle_critic_query`` (read-only critic prompt)
    rather than the default board handler — otherwise the agent
    would execute the critic prompt as a normal work task.
    """
    if message is None or not message.metadata:
        return False
    return message.metadata.get("plan_critique_critic") == "true"


def _get_peer_query_sender(message: Message | None) -> str:
    """Extract the sender agent ID from a peer query message."""
    if not message or not message.metadata:
        return "unknown"
    return message.metadata.get("from_agent", "unknown")


def _extract_text(message: Message | None) -> str:
    """Pull plain text from an A2A Message."""
    if not message or not message.parts:
        return ""
    parts: list[str] = []
    for part in message.parts:
        root = part.root if hasattr(part, "root") else part
        if hasattr(root, "text"):
            parts.append(root.text)
    return "\n".join(parts)


def _format_tool_desc(tool_name: str, tool_input: dict) -> str:
    """Generate a short human-readable tool description."""
    if tool_name in ("Read", "read_file"):
        path = tool_input.get("file_path") or tool_input.get("path", "")
        return f"Reading {path}"
    elif tool_name in ("Write", "write_file"):
        path = tool_input.get("file_path") or tool_input.get("path", "")
        return f"Writing {path}"
    elif tool_name in ("Edit", "edit_file"):
        path = tool_input.get("file_path") or tool_input.get("path", "")
        return f"Editing {path}"
    elif tool_name in ("Bash", "bash"):
        cmd = tool_input.get("command", "")[:80]
        return f"Running: {cmd}"
    elif tool_name in ("Glob", "glob"):
        pattern = tool_input.get("pattern", "")
        return f"Searching files: {pattern}"
    elif tool_name in ("Grep", "grep"):
        pattern = tool_input.get("pattern", "")
        return f"Searching content: {pattern}"
    return f"Calling {tool_name}"
