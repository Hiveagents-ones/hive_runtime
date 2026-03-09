# -*- coding: utf-8 -*-
"""Integration tests for A2A Agent Server.

These tests start the actual ASGI app and send real A2A requests.
They do NOT require Claude Code CLI — only test the A2A protocol layer.
"""
from __future__ import annotations

import json
import os
import pytest
import pytest_asyncio
from unittest.mock import AsyncMock, patch

os.environ.setdefault("AGENT_ROLE", "test-agent")
os.environ.setdefault("WORKSPACE_DIR", "/tmp/test-workspace")

from httpx import ASGITransport, AsyncClient

from agent_server.executor import HiveCoreAgentExecutor


def _make_app():
    """Create a fresh ASGI app."""
    with patch.dict(os.environ, {
        "AGENT_ROLE": "integration-test",
        "AGENT_DESCRIPTION": "Test agent for integration tests",
        "AGENT_SKILLS_JSON": '[{"id":"test","name":"Testing","tags":["test"]}]',
    }):
        from agent_server.main import create_app
        return create_app()


@pytest_asyncio.fixture
async def client():
    """Create an async test client."""
    app = _make_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


# ---------------------------------------------------------------------------
# Health + Agent Card
# ---------------------------------------------------------------------------


class TestHealthAndCard:
    @pytest.mark.asyncio
    async def test_health(self, client):
        resp = await client.get("/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ok"

    @pytest.mark.asyncio
    async def test_agent_card(self, client):
        resp = await client.get("/.well-known/agent-card.json")
        assert resp.status_code == 200
        card = resp.json()
        assert "HiveCore" in card["name"]
        assert card["capabilities"]["streaming"] is True
        assert len(card["skills"]) >= 1


# ---------------------------------------------------------------------------
# A2A message/send (protocol layer only)
# ---------------------------------------------------------------------------


class TestMessageSend:
    @pytest.mark.asyncio
    async def test_send_invokes_executor(self, client):
        """message/send reaches the executor (mocked to avoid real CLI call)."""
        payload = {
            "jsonrpc": "2.0",
            "id": "test-1",
            "method": "message/send",
            "params": {
                "message": {
                    "messageId": "msg-001",
                    "role": "user",
                    "parts": [
                        {"kind": "text", "text": "Create hello.py"}
                    ],
                }
            },
        }

        # Mock _run_claude_code and _deliver_workspace on the executor class
        mock_result = {
            "success": True,
            "output": "Created hello.py",
            "error": "",
            "usage": {"input_tokens": 50},
        }

        with patch.object(
            HiveCoreAgentExecutor, "_run_claude_code",
            new_callable=AsyncMock, return_value=mock_result,
        ), patch.object(
            HiveCoreAgentExecutor, "_deliver_workspace",
            new_callable=AsyncMock, return_value=True,
        ), patch.object(
            HiveCoreAgentExecutor, "_list_workspace_files",
            new_callable=AsyncMock, return_value=[{"path": "hello.py"}],
        ):
            resp = await client.post(
                "/",
                json=payload,
                headers={"Content-Type": "application/json"},
            )

        assert resp.status_code == 200
        result = resp.json()
        assert "result" in result
        # Task should be completed
        task = result["result"]
        assert task["status"]["state"] == "completed"
        # Should have artifacts
        assert len(task.get("artifacts", [])) > 0

    @pytest.mark.asyncio
    async def test_send_failure_returns_failed_state(self, client):
        """When Claude Code fails, task state should be 'failed'."""
        payload = {
            "jsonrpc": "2.0",
            "id": "test-2",
            "method": "message/send",
            "params": {
                "message": {
                    "messageId": "msg-002",
                    "role": "user",
                    "parts": [
                        {"kind": "text", "text": "Do something impossible"}
                    ],
                }
            },
        }

        mock_result = {
            "success": False,
            "output": "",
            "error": "Claude Code exited with code 1",
            "usage": {},
        }

        with patch.object(
            HiveCoreAgentExecutor, "_run_claude_code",
            new_callable=AsyncMock, return_value=mock_result,
        ), patch.object(
            HiveCoreAgentExecutor, "_deliver_workspace",
            new_callable=AsyncMock, return_value=False,
        ), patch.object(
            HiveCoreAgentExecutor, "_list_workspace_files",
            new_callable=AsyncMock, return_value=[],
        ):
            resp = await client.post(
                "/",
                json=payload,
                headers={"Content-Type": "application/json"},
            )

        assert resp.status_code == 200
        result = resp.json()
        assert "result" in result
        assert result["result"]["status"]["state"] == "failed"
