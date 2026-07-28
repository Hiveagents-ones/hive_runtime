# -*- coding: utf-8 -*-
"""user-gate MCP server — human-in-the-loop confirmation.

Lets an agent pause mid-execution and ask the human user a yes/no
question, blocking until the user answers (or a timeout elapses).  Runs
as a stdio MCP server spawned by Claude Code via ``--mcp-config``.

Mechanism (no direct DB / Redis access — the container is a lightweight
execution environment):

1. The tool locates the agent's *current* task on its own A2A task board
   (``GET /taskboard``) and PATCHes it to ``blocked`` with the question
   stashed in ``metadata`` (``user_gate_question`` + ``user_gate_request_id``).
2. The orchestrator scans task boards, surfaces the question to the user
   via SSE, and marks the round ``waiting_user`` through the backend API.
3. When the user replies, the backend publishes the answer, the
   orchestrator PATCHes the task to ``pending`` with
   ``metadata.user_gate_reply`` set, which also wakes the board loop.
4. This tool polls ``GET /taskboard`` (whole board, then filters locally —
   never ``GET /taskboard/tasks/{id}`` which historically 405-loops) until
   it sees the reply, then returns ``"yes"`` / ``"no"`` (or the raw text).

Environment variables:
    AGENT_ID:  Current agent identifier (for logging / attribution).
    A2A_PORT:  Port the agent's own A2A server listens on (default 48001,
        matching ``deploy/agent/start.sh``).  Inherited from the sidecar
        container environment; the orchestrator does not need to inject it.

Tools:
    request_confirmation(question)  — Ask the user a yes/no question and
        block until they answer.  Returns "yes" / "no" / "timeout: ...".
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import re
import sys
import time
import uuid
from typing import Any, Awaitable, Callable

from mcp.server.fastmcp import FastMCP

logging.basicConfig(
    level=logging.INFO,
    format="[user-gate] %(asctime)s %(levelname)s %(message)s",
    stream=sys.stderr,
)
logger = logging.getLogger(__name__)

# Poll cadence and overall wait budget for a user reply. The wait budget
# is intentionally enormous (7 days): waiting is the user's paid time and
# the backend overdraft sweeper owns termination (fails the round once the
# tenant balance goes negative), not a container-side clock.
_POLL_INTERVAL_SECONDS = 3.0
_TIMEOUT_SECONDS = 604800.0  # 7 days — backend owns termination


def _self_base_url() -> str:
    """Return the agent's own A2A base URL (its task board lives here)."""
    port = os.environ.get("A2A_PORT", "48001")
    return f"http://127.0.0.1:{port}"


def _normalize_answer(answer: Any) -> str:
    """Coerce a user reply into a stable ``yes`` / ``no`` (or raw text).

    Args:
        answer (`Any`):
            The raw reply value carried on ``metadata.user_gate_reply``.

    Returns:
        `str`:
            ``"yes"`` / ``"no"`` for recognised affirmatives / negatives,
            otherwise the trimmed original text (falling back to ``"no"``).
    """
    if isinstance(answer, bool):
        return "yes" if answer else "no"
    text = str(answer).strip()
    low = text.lower()
    if low in (
        "yes", "true", "y", "1", "confirm", "approve", "approved", "ok",
        "同意", "是", "确认", "好",
    ):
        return "yes"
    if low in (
        "no", "false", "n", "0", "reject", "rejected", "deny", "cancel",
        "拒绝", "否", "取消", "不",
    ):
        return "no"
    return text or "no"


def _validate_confirmation_question(question: str) -> str | None:
    """Require one concrete action that can be answered yes or no."""
    text = str(question or "").strip()
    if not text:
        return "question must not be empty"
    numbered_choice = re.search(
        r"(?i)(?:\(\s*[12]\s*\)|（\s*[12]\s*）|"
        r"\b[12]\s*[.)、:]|选项\s*[一二12]|option\s*[12])",
        text,
    )
    if numbered_choice:
        return (
            "question must ask one concrete yes/no action; "
            "numbered or multiple-choice options are not supported"
        )
    return None


def _find_task(board: dict | None, task_id: str) -> dict | None:
    """Locate a task dict by id within a ``GET /taskboard`` response."""
    if not board:
        return None
    for task in board.get("tasks", []) or []:
        if task.get("task_id") == task_id:
            return task
    return None


def _pick_active_task_id(board: dict | None) -> str:
    """Choose the task the confirmation should attach to.

    Prefers the board's ``current_task_id``; falls back to the first
    ``in_progress`` task (that is the one Claude Code is running when this
    tool is invoked).

    Args:
        board (`dict | None`):
            The ``GET /taskboard`` response body.

    Returns:
        `str`:
            The chosen task id, or ``""`` when the board has no active task.
    """
    if not board:
        return ""
    current = board.get("current_task_id")
    if current:
        return str(current)
    for task in board.get("tasks", []) or []:
        if task.get("status") == "in_progress" and task.get("task_id") != "_meta":
            return str(task.get("task_id"))
    return ""


async def _resolve_confirmation(
    question: str,
    *,
    client: Any,
    base_url: str,
    agent_id: str = "unknown",
    poll_interval: float = _POLL_INTERVAL_SECONDS,
    timeout_seconds: float = _TIMEOUT_SECONDS,
    now: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> str:
    """Block until the user answers ``question`` (pure, injectable core).

    Kept free of module-level state / real ``httpx`` construction so unit
    tests can drive it with a fake async HTTP client and a fake clock.

    Args:
        question (`str`):
            The yes/no question to surface to the user.
        client (`Any`):
            An ``httpx.AsyncClient``-like object exposing async ``get`` and
            ``patch``.
        base_url (`str`):
            The agent's own A2A base URL (e.g. ``http://127.0.0.1:48001``).
        agent_id (`str`, optional):
            Current agent id (logging only).
        poll_interval (`float`, optional):
            Seconds between board polls.
        timeout_seconds (`float`, optional):
            Total wait budget before giving up.
        now (`Callable[[], float]`, optional):
            Monotonic clock source (injectable for tests).
        sleep (`Callable[[float], Awaitable[None]]`, optional):
            Async sleep (injectable for tests).

    Returns:
        `str`:
            ``"yes"`` / ``"no"`` / raw reply text, or ``"timeout: ..."`` /
            ``"error: ..."``.
    """
    question_error = _validate_confirmation_question(question)
    if question_error:
        return f"error: {question_error}"
    board = await _get_board(client, base_url)
    task_id = _pick_active_task_id(board)
    if not task_id:
        return "error: no active task found to attach the confirmation to"
    task = _find_task(board, task_id) or {}
    metadata = task.get("metadata") or {}
    question_digest = hashlib.sha256(question.encode("utf-8")).hexdigest()
    round_id = os.environ.get("EXECUTION_ROUND_ID", "")
    existing_request_id = str(metadata.get("user_gate_request_id", ""))
    if existing_request_id:
        if (
            not round_id
            or metadata.get("execution_round_id") != round_id
            or metadata.get("user_gate_question_digest") != question_digest
        ):
            return "error: existing user-gate identity does not match runtime"
        if "user_gate_reply" in metadata:
            return _normalize_answer(metadata.get("user_gate_reply"))
        request_id = existing_request_id
    else:
        if not round_id:
            return "error: execution round identity is required"
        request_id = uuid.uuid4().hex
    logger.info(
        "[%s] request_confirmation on task %s (req %s): %s",
        agent_id, task_id, request_id, question[:120],
    )

    # 1. Block the task and stash a round-bound request for the orchestrator
    # to scan. A resumed task reuses the persisted request and must not
    # overwrite its metadata with a new UUID.
    if not existing_request_id:
        await client.patch(
            f"{base_url}/taskboard/tasks/{task_id}",
            json={
                "status": "blocked",
                "metadata": {
                    "user_gate_question": question,
                    "user_gate_request_id": request_id,
                    "user_gate_question_digest": question_digest,
                    "execution_round_id": round_id,
                },
            },
        )

    # 2. Poll the whole board (never the single-task path — 405 landmine)
    #    and filter locally for our reply.
    deadline = now() + timeout_seconds
    while now() < deadline:
        board = await _get_board(client, base_url)
        task = _find_task(board, task_id)
        if task is not None:
            meta = task.get("metadata") or {}
            if (
                meta.get("user_gate_request_id") == request_id
                and "user_gate_reply" in meta
            ):
                answer = _normalize_answer(meta.get("user_gate_reply"))
                await _restore_in_progress(client, base_url, task_id)
                logger.info(
                    "[%s] confirmation %s answered: %s",
                    agent_id, request_id, answer,
                )
                return answer
        await sleep(poll_interval)

    # 3. Timed out — unblock so the agent isn't stuck, then report.
    await _restore_in_progress(client, base_url, task_id)
    minutes = int(timeout_seconds / 60)
    logger.warning(
        "[%s] confirmation %s timed out after %dm", agent_id, request_id, minutes,
    )
    return f"timeout: no user response within {minutes} minutes"


async def _get_board(client: Any, base_url: str) -> dict | None:
    """Fetch the full task board, swallowing transient errors."""
    try:
        resp = await client.get(f"{base_url}/taskboard")
        resp.raise_for_status()
        return resp.json()
    except Exception as exc:  # noqa: BLE001
        logger.debug("taskboard GET failed: %s", exc)
        return None


async def _restore_in_progress(client: Any, base_url: str, task_id: str) -> None:
    """Best-effort: return the task to in_progress after the wait ends."""
    try:
        resp = await client.patch(
            f"{base_url}/taskboard/tasks/{task_id}",
            json={"status": "in_progress"},
        )
        resp.raise_for_status()
    except Exception as exc:  # noqa: BLE001
        logger.debug("taskboard restore PATCH failed: %s", exc)


def create_server() -> FastMCP:
    """Create the user-gate MCP server."""
    mcp = FastMCP("user-gate")

    @mcp.tool()
    async def request_confirmation(question: str) -> str:
        """Ask the human user to confirm before proceeding, and wait.

        Call this WHENEVER the task or requirement says the user must
        approve something before it is applied — e.g. "show me the
        banner copy and get my confirmation before publishing", "get my
        sign-off before changing live content". Platform acceptance
        FAILS such requirements when no confirmation happened, no
        matter how good the implementation is, so calling this is
        mandatory rather than optional in those cases.

        Also use it for genuinely blocking, hard-to-reverse decisions
        that need a human call — e.g. "The design implies deleting the
        existing users table; proceed?" or "Two conflicting layouts are
        possible; use the single-column one?".  Execution pauses (and
        keeps billing) until the user answers or 30 minutes elapse.

        Do NOT use it for routine choices you can make yourself, or to
        ask teammates — use ``ask_peer`` for inter-agent questions.

        Args:
            question: One concrete action phrased as a clear yes/no
                question. Numbered or multiple-choice options are rejected.

        Returns:
            "yes" or "no" (the user's decision), the raw reply text for
            free-form answers, or a "timeout: ..." / "error: ..." string
            when no usable answer was obtained.
        """
        import httpx

        base_url = _self_base_url()
        agent_id = os.environ.get("AGENT_ID", "unknown")
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                return await _resolve_confirmation(
                    question,
                    client=client,
                    base_url=base_url,
                    agent_id=agent_id,
                )
        except Exception as exc:  # noqa: BLE001
            logger.warning("request_confirmation failed: %s", exc)
            return f"error: {exc}"

    return mcp


def main() -> None:
    """Run the user-gate MCP server."""
    agent_id = os.environ.get("AGENT_ID", "unknown")
    logger.info(
        "Starting user-gate MCP server for agent '%s' (a2a=%s)",
        agent_id, _self_base_url(),
    )
    server = create_server()
    server.run()


if __name__ == "__main__":
    main()
