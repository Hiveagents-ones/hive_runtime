# -*- coding: utf-8 -*-
"""Unit tests for HiveCoreAgentExecutor."""
from __future__ import annotations

import asyncio
import json
import os
import pytest
from unittest.mock import AsyncMock, patch

# Ensure env is set before importing executor
os.environ.setdefault("AGENT_ROLE", "test-agent")
os.environ.setdefault("WORKSPACE_DIR", "/tmp/test-workspace")

from agent_server.executor import (
    HiveCoreAgentExecutor,
    _extract_text,
    _format_tool_desc,
)
from a2a.types import Message, Part, TextPart, TaskState


# ---------------------------------------------------------------------------
# Helper: extract_text
# ---------------------------------------------------------------------------


class TestExtractText:
    def test_none_message(self):
        assert _extract_text(None) == ""

    def test_empty_parts(self):
        msg = Message(role="user", parts=[], messageId="m1")
        assert _extract_text(msg) == ""

    def test_single_text_part(self):
        msg = Message(
            role="user",
            parts=[Part(root=TextPart(text="hello world"))],
            messageId="m1",
        )
        assert _extract_text(msg) == "hello world"

    def test_multiple_text_parts(self):
        msg = Message(
            role="user",
            parts=[
                Part(root=TextPart(text="part1")),
                Part(root=TextPart(text="part2")),
            ],
            messageId="m1",
        )
        assert _extract_text(msg) == "part1\npart2"


# ---------------------------------------------------------------------------
# Helper: format_tool_desc
# ---------------------------------------------------------------------------


class TestFormatToolDesc:
    def test_read(self):
        assert _format_tool_desc("Read", {"file_path": "/app/main.py"}) == "Reading /app/main.py"

    def test_write(self):
        assert _format_tool_desc("Write", {"file_path": "/app/new.py"}) == "Writing /app/new.py"

    def test_edit(self):
        assert _format_tool_desc("Edit", {"file_path": "/app/x.py"}) == "Editing /app/x.py"

    def test_bash(self):
        assert _format_tool_desc("Bash", {"command": "npm install"}) == "Running: npm install"

    def test_glob(self):
        assert _format_tool_desc("Glob", {"pattern": "**/*.py"}) == "Searching files: **/*.py"

    def test_grep(self):
        assert _format_tool_desc("Grep", {"pattern": "TODO"}) == "Searching content: TODO"

    def test_unknown_tool(self):
        assert _format_tool_desc("CustomTool", {}) == "Calling CustomTool"


# ---------------------------------------------------------------------------
# Executor: _build_prompt
# ---------------------------------------------------------------------------


class TestBuildPrompt:
    def test_includes_system_prompt(self):
        executor = HiveCoreAgentExecutor()
        executor.system_prompt = "You are a backend engineer."
        prompt = executor._build_prompt("Create an API")
        assert "You are a backend engineer." in prompt
        assert "Create an API" in prompt

    def test_includes_workspace_constraint(self):
        executor = HiveCoreAgentExecutor()
        executor.working_dir = "/workspace/working"
        prompt = executor._build_prompt("Build something")
        assert "/workspace/working" in prompt
        assert "git add" in prompt

    def test_no_system_prompt(self):
        executor = HiveCoreAgentExecutor()
        executor.system_prompt = ""
        prompt = executor._build_prompt("Task here")
        # Should not start with empty section
        assert prompt.startswith("## Workspace")


# ---------------------------------------------------------------------------
# Executor: _handle_stream_event
# ---------------------------------------------------------------------------


class TestHandleStreamEvent:
    @pytest.fixture
    def setup(self):
        executor = HiveCoreAgentExecutor()
        executor.role = "test"

        event_queue = AsyncMock()
        event_queue.enqueue_event = AsyncMock()

        class FakeTask:
            id = "task-1"
            context_id = "ctx-1"

        return executor, event_queue, FakeTask(), [], {}

    @pytest.mark.asyncio
    async def test_assistant_text_event(self, setup):
        executor, eq, task, chunks, usage = setup

        event = {
            "type": "assistant",
            "message": {
                "content": [{"type": "text", "text": "Analyzing the request..."}]
            },
        }
        await executor._handle_stream_event(event, eq, task, chunks, usage)

        assert "Analyzing the request..." in chunks
        eq.enqueue_event.assert_called()

    @pytest.mark.asyncio
    async def test_assistant_tool_use_event(self, setup):
        executor, eq, task, chunks, usage = setup

        event = {
            "type": "assistant",
            "message": {
                "content": [
                    {
                        "type": "tool_use",
                        "name": "Write",
                        "input": {"file_path": "/app/hello.py"},
                    }
                ]
            },
        }
        await executor._handle_stream_event(event, eq, task, chunks, usage)

        eq.enqueue_event.assert_called()
        # Verify the status message mentions writing
        call_args = eq.enqueue_event.call_args[0][0]
        assert call_args.status.state == TaskState.working

    @pytest.mark.asyncio
    async def test_tool_result_event(self, setup):
        executor, eq, task, chunks, usage = setup

        event = {
            "type": "user",
            "message": {
                "content": [
                    {"type": "tool_result", "tool_use_id": "t1", "is_error": False}
                ]
            },
        }
        await executor._handle_stream_event(event, eq, task, chunks, usage)

        eq.enqueue_event.assert_called()

    @pytest.mark.asyncio
    async def test_tool_result_error(self, setup):
        executor, eq, task, chunks, usage = setup

        event = {
            "type": "user",
            "message": {
                "content": [
                    {"type": "tool_result", "tool_use_id": "t1", "is_error": True}
                ]
            },
        }
        await executor._handle_stream_event(event, eq, task, chunks, usage)

        eq.enqueue_event.assert_called()

    @pytest.mark.asyncio
    async def test_result_event_with_usage(self, setup):
        executor, eq, task, chunks, usage = setup

        event = {
            "type": "result",
            "result": "All done!",
            "usage": {"input_tokens": 100, "output_tokens": 50},
            "total_cost_usd": 0.005,
            "num_turns": 3,
        }
        await executor._handle_stream_event(event, eq, task, chunks, usage)

        assert "All done!" in chunks
        assert usage["total_cost_usd"] == 0.005
        assert usage["num_turns"] == 3
        assert usage["input_tokens"] == 100

    @pytest.mark.asyncio
    async def test_unknown_event_ignored(self, setup):
        executor, eq, task, chunks, usage = setup

        event = {"type": "system", "data": "something"}
        await executor._handle_stream_event(event, eq, task, chunks, usage)

        eq.enqueue_event.assert_not_called()
        assert len(chunks) == 0
