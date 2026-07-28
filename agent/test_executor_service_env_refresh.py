"""Late services.json binding must reach sidecar worker subprocesses."""

import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from agent_server import executor as executor_module
from agent_server.executor import (
    HiveCoreAgentExecutor,
    _refresh_service_environment,
)


def _services_file(tmp_path):
    path = tmp_path / "services.json"
    path.write_text(json.dumps({
        "services": {
            "frontend": {
                "port": 5173,
                "service_runners": ["frontend-agent"],
            },
            "backend": {
                "port": 3001,
                "service_runners": ["backend-agent"],
            },
        },
    }), encoding="utf-8")
    return path


def test_refresh_assigns_port_after_services_file_appears(
    tmp_path,
    monkeypatch,
):
    path = _services_file(tmp_path)
    monkeypatch.delenv("MY_SERVICE_PORT", raising=False)

    applied = _refresh_service_environment(
        str(path),
        "frontend-agent",
    )

    assert applied["MY_SERVICE_PORT"] == "5173"
    assert os.environ["MY_SERVICE_PORT"] == "5173"
    assert os.environ["FRONTEND_PORT"] == "5173"
    assert os.environ["BACKEND_PORT"] == "3001"


def test_refresh_clears_stale_primary_port_for_non_runner(
    tmp_path,
    monkeypatch,
):
    path = _services_file(tmp_path)
    monkeypatch.setenv("MY_SERVICE_PORT", "9999")

    applied = _refresh_service_environment(str(path), "ui-agent")

    assert "MY_SERVICE_PORT" not in applied
    assert "MY_SERVICE_PORT" not in os.environ


def test_board_entry_refreshes_service_environment():
    source = HiveCoreAgentExecutor._execute_board.__code__.co_names

    assert "_refresh_service_environment" in source


def test_refresh_clears_ports_when_services_file_disappears(
    tmp_path,
    monkeypatch,
):
    path = _services_file(tmp_path)
    _refresh_service_environment(str(path), "frontend-agent")
    path.unlink()

    applied = _refresh_service_environment(str(path), "frontend-agent")

    assert applied == {}
    assert "MY_SERVICE_PORT" not in os.environ
    assert "FRONTEND_PORT" not in os.environ
    assert "BACKEND_PORT" not in os.environ


def test_refresh_clears_ports_when_services_file_is_invalid(
    tmp_path,
    monkeypatch,
):
    path = _services_file(tmp_path)
    _refresh_service_environment(str(path), "frontend-agent")
    path.write_text("{not-json", encoding="utf-8")

    applied = _refresh_service_environment(str(path), "frontend-agent")

    assert applied == {}
    assert "MY_SERVICE_PORT" not in os.environ
    assert "FRONTEND_PORT" not in os.environ
    assert "BACKEND_PORT" not in os.environ


@pytest.mark.asyncio
async def test_legacy_single_task_refreshes_environment_before_claude(
    monkeypatch,
):
    calls = []

    class StopAfterClaudeEntry(Exception):
        pass

    def refresh():
        calls.append("refresh")

    async def run_claude(*_args, **_kwargs):
        calls.append("claude")
        raise StopAfterClaudeEntry

    monkeypatch.setattr(
        executor_module,
        "_refresh_service_environment",
        refresh,
    )
    worker = HiveCoreAgentExecutor.__new__(HiveCoreAgentExecutor)
    worker.role = "legacy-agent"
    worker._run_claude_code = run_claude
    event_queue = SimpleNamespace(enqueue_event=AsyncMock())
    task = SimpleNamespace(id="legacy-task", context_id="legacy-context")

    with pytest.raises(StopAfterClaudeEntry):
        await worker._execute_single_task(
            "legacy work",
            event_queue,
            task,
            SimpleNamespace(),
        )

    assert calls == ["refresh", "claude"]


def _board_worker(board):
    worker = HiveCoreAgentExecutor.__new__(HiveCoreAgentExecutor)
    worker.board = board
    worker.role = "frontend-agent"
    worker.system_prompt = ""
    worker.persona = ""
    worker.working_dir = "/workspace"
    worker._wake_event = None
    worker._build_board_prompt = lambda *_args: "work"
    worker._cleanup_between_tasks = AsyncMock()
    worker._deliver_workspace = AsyncMock()
    worker._list_workspace_files = AsyncMock(return_value=[])
    worker._usage_with_identity = lambda usage, **_kwargs: usage
    return worker


@pytest.mark.asyncio
async def test_board_refreshes_service_env_after_wait_before_first_claude(
    tmp_path,
    monkeypatch,
):
    from hivecore_core.ones.task_board import AgentTaskBoard, TaskItem

    services_path = tmp_path / "services.json"
    board = AgentTaskBoard(agent_id="frontend-agent", agent_name="Frontend")
    worker = _board_worker(board)
    observed_ports = []
    wait_count = 0

    def refresh():
        return _refresh_service_environment(
            str(services_path),
            "frontend-agent",
        )

    async def wait_for_late_task(timeout):
        nonlocal wait_count
        wait_count += 1
        if wait_count == 1:
            _services_file(tmp_path)
            board.add_task(TaskItem(task_id="late-task", description="work"))

    async def run_claude(*_args, **_kwargs):
        observed_ports.append(os.environ.get("MY_SERVICE_PORT"))
        return {"success": True, "output": "done", "error": "", "usage": {}}

    monkeypatch.setattr(executor_module, "_refresh_service_environment", refresh)
    monkeypatch.setenv("AGENT_IDLE_TIMEOUT", "0")
    monkeypatch.delenv("MY_SERVICE_PORT", raising=False)
    worker._wait_for_wake = wait_for_late_task
    worker._run_claude_code = run_claude
    event_queue = SimpleNamespace(enqueue_event=AsyncMock())
    updater = SimpleNamespace(complete=AsyncMock(), failed=AsyncMock())

    await worker._execute_board(
        event_queue,
        SimpleNamespace(id="board", context_id="context"),
        updater,
        "",
    )

    assert observed_ports == ["5173"]


@pytest.mark.asyncio
async def test_board_refreshes_service_env_before_retry_claude(
    tmp_path,
    monkeypatch,
):
    from hivecore_core.ones.task_board import AgentTaskBoard, TaskItem

    services_path = _services_file(tmp_path)
    board = AgentTaskBoard(agent_id="frontend-agent", agent_name="Frontend")
    board.add_task(TaskItem(task_id="retry-task", description="work"))
    worker = _board_worker(board)
    observed_ports = []

    def refresh():
        return _refresh_service_environment(
            str(services_path),
            "frontend-agent",
        )

    async def run_claude(*_args, **_kwargs):
        observed_ports.append(os.environ.get("MY_SERVICE_PORT"))
        if len(observed_ports) == 1:
            payload = json.loads(services_path.read_text(encoding="utf-8"))
            payload["services"]["frontend"]["port"] = 5174
            services_path.write_text(json.dumps(payload), encoding="utf-8")
            return {
                "success": True,
                "output": "[MCP_RELOAD]",
                "error": "",
                "usage": {},
            }
        return {"success": True, "output": "done", "error": "", "usage": {}}

    monkeypatch.setattr(executor_module, "_refresh_service_environment", refresh)
    monkeypatch.setenv("AGENT_IDLE_TIMEOUT", "0")
    worker._run_claude_code = run_claude
    event_queue = SimpleNamespace(enqueue_event=AsyncMock())
    updater = SimpleNamespace(complete=AsyncMock(), failed=AsyncMock())

    await worker._execute_board(
        event_queue,
        SimpleNamespace(id="board", context_id="context"),
        updater,
        "",
    )

    assert observed_ports == ["5173", "5174"]
