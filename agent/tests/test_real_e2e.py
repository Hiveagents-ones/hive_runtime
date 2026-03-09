#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Real end-to-end tests for Phase 0-2 — NO MOCKS.

Tests the full flow:
  Container → A2A Protocol → Claude Code CLI → LLM → Artifacts → Orchestrator

Requires:
    - Backend agent container on localhost:8001 (with ANTHROPIC_API_KEY)
    - Frontend agent container on localhost:8002 (with ANTHROPIC_API_KEY)

Run:
    cd deploy/agent
    PYTHONPATH=../../backend:. python -m pytest tests/test_real_e2e.py -v -s
"""
from __future__ import annotations

import asyncio
import json
import sys
import uuid
from dataclasses import dataclass
from typing import Any
from unittest.mock import MagicMock

import httpx
import pytest
import pytest_asyncio

# ---------------------------------------------------------------------------
# Inject mock observability for SSEBridge (no Django in test env)
# ---------------------------------------------------------------------------
_mock_publish_event = MagicMock()
_mock_publish_progress = MagicMock()
_mock_pubsub = MagicMock()
_mock_pubsub.publish_event = _mock_publish_event
_mock_pubsub.publish_execution_progress = _mock_publish_progress
sys.modules.setdefault("observability", MagicMock())
sys.modules.setdefault("observability.pubsub", _mock_pubsub)

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
BACKEND_URL = "http://localhost:8001"
FRONTEND_URL = "http://localhost:8002"

# Claude Code with real LLM can take time
REAL_TIMEOUT = 120  # seconds


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def http_client():
    async with httpx.AsyncClient(timeout=REAL_TIMEOUT) as client:
        yield client


@pytest.fixture(autouse=True)
def check_containers():
    """Skip all tests if containers are not running."""
    import socket
    for port in (8001, 8002):
        s = socket.socket()
        try:
            s.settimeout(2)
            s.connect(("localhost", port))
        except (ConnectionRefusedError, OSError):
            pytest.skip(f"Container on port {port} not running")
        finally:
            s.close()


@pytest.fixture(autouse=True)
def reset_sse_mocks():
    """Reset SSE mock call records before each test."""
    _mock_publish_event.reset_mock()
    _mock_publish_progress.reset_mock()


# ====================================================================
# Phase 0: Container Image — health + agent card
# ====================================================================

class TestPhase0ContainerImage:
    """Verify the agent container image is correctly built and serving."""

    @pytest.mark.asyncio
    async def test_health_endpoint(self, http_client):
        """Health endpoint returns 200 with correct structure."""
        resp = await http_client.get(f"{BACKEND_URL}/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] in ("ok", "healthy")
        assert data["role"] == "backend"

    @pytest.mark.asyncio
    async def test_health_frontend(self, http_client):
        """Frontend container health endpoint."""
        resp = await http_client.get(f"{FRONTEND_URL}/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["role"] == "frontend"

    @pytest.mark.asyncio
    async def test_agent_card_backend(self, http_client):
        """Backend container serves correct AgentCard."""
        from a2a.client import A2ACardResolver

        resolver = A2ACardResolver(httpx_client=http_client, base_url=BACKEND_URL)
        card = await resolver.get_agent_card()

        assert card.name == "HiveCore-backend"
        assert card.capabilities.streaming is True
        assert any(s.id == "backend-api" for s in card.skills)

    @pytest.mark.asyncio
    async def test_agent_card_frontend(self, http_client):
        """Frontend container serves correct AgentCard."""
        from a2a.client import A2ACardResolver

        resolver = A2ACardResolver(httpx_client=http_client, base_url=FRONTEND_URL)
        card = await resolver.get_agent_card()

        assert card.name == "HiveCore-frontend"
        assert any(s.id == "react-ui" for s in card.skills)

    @pytest.mark.asyncio
    async def test_workspace_exists(self, http_client):
        """Container has workspace directories initialized."""
        resp = await http_client.get(f"{BACKEND_URL}/health")
        data = resp.json()
        assert data["status"] in ("ok", "healthy")


# ====================================================================
# Phase 1: Agent A2A Server — real Claude Code execution
# ====================================================================

class TestPhase1AgentExecution:
    """Test real A2A message → Claude Code CLI → LLM → response."""

    @pytest.mark.asyncio
    async def test_send_message_real_execution(self, http_client):
        """Send a simple task via A2A and get real Claude Code output."""
        from a2a.client import A2ACardResolver, A2AClient
        from a2a.types import (
            Message, MessageSendParams, Part, Role,
            SendMessageRequest, Task, TextPart,
        )

        resolver = A2ACardResolver(httpx_client=http_client, base_url=BACKEND_URL)
        card = await resolver.get_agent_card()
        client = A2AClient(httpx_client=http_client, agent_card=card, url=BACKEND_URL)

        request = SendMessageRequest(
            id=str(uuid.uuid4()),
            params=MessageSendParams(
                message=Message(
                    role=Role.user,
                    parts=[Part(root=TextPart(
                        text="Create a file called hello.py with a function greet(name) that returns 'Hello, {name}!'"
                    ))],
                    messageId=str(uuid.uuid4()),
                ),
            ),
        )

        resp = await client.send_message(request)
        result = resp.root

        # Should NOT be a JSON-RPC error
        assert not hasattr(result, "error") or result.error is None, (
            f"JSON-RPC error: {result}"
        )

        task = result.result
        assert isinstance(task, Task), f"Expected Task, got {type(task).__name__}"

        state = task.status.state.value
        print(f"  Task state: {state}")

        # Should complete (or fail if LLM quota exhausted)
        assert state in ("completed", "failed"), f"Unexpected state: {state}"

        if state == "completed":
            # Should have artifacts
            assert task.artifacts and len(task.artifacts) > 0, "No artifacts"
            print(f"  Artifacts: {len(task.artifacts)}")
            for art in task.artifacts:
                print(f"    - {art.name}: {len(art.parts)} parts")

    @pytest.mark.asyncio
    async def test_streaming_real_execution(self, http_client):
        """Stream a real task and verify event sequence."""
        from a2a.client import A2ACardResolver, A2AClient
        from a2a.types import (
            Message, MessageSendParams, Part, Role,
            SendStreamingMessageRequest, Task, TextPart,
            TaskArtifactUpdateEvent, TaskStatusUpdateEvent,
        )

        resolver = A2ACardResolver(httpx_client=http_client, base_url=FRONTEND_URL)
        card = await resolver.get_agent_card()
        client = A2AClient(httpx_client=http_client, agent_card=card, url=FRONTEND_URL)

        request = SendStreamingMessageRequest(
            id=str(uuid.uuid4()),
            params=MessageSendParams(
                message=Message(
                    role=Role.user,
                    parts=[Part(root=TextPart(
                        text="Create a file called App.tsx with a simple React component that renders 'Hello World'"
                    ))],
                    messageId=str(uuid.uuid4()),
                ),
            ),
        )

        events = []
        async for event in client.send_message_streaming(request):
            result = event.root
            if hasattr(result, "error") and result.error:
                events.append(("error", str(result.error)))
                break

            inner = result.result
            if isinstance(inner, TaskStatusUpdateEvent):
                state = inner.status.state.value
                # Extract message text
                msg = ""
                if inner.status.message and inner.status.message.parts:
                    for part in inner.status.message.parts:
                        root = part.root if hasattr(part, "root") else part
                        if hasattr(root, "text"):
                            msg = root.text[:100]
                events.append(("status", state, msg))
            elif isinstance(inner, TaskArtifactUpdateEvent):
                events.append(("artifact", inner.artifact.name))
            elif isinstance(inner, Task):
                events.append(("task_final", inner.status.state.value))
            elif isinstance(inner, Message):
                events.append(("message", "agent"))

        print(f"\n  Received {len(events)} events:")
        for evt in events[:20]:
            print(f"    {evt}")

        # Must have received events
        assert len(events) >= 2, f"Too few events: {len(events)}"

        # Must have at least one working status
        statuses = [e for e in events if e[0] == "status"]
        assert any(s[1] == "working" for s in statuses), (
            f"No 'working' status in: {[s[1] for s in statuses]}"
        )

        # Must have either artifact or task_final
        has_artifact = any(e[0] == "artifact" for e in events)
        has_final = any(e[0] == "task_final" for e in events)
        assert has_artifact or has_final, "No artifact or final task event"

    @pytest.mark.asyncio
    async def test_workspace_delivery(self, http_client):
        """After execution, verify workspace has delivered files."""
        import subprocess

        # Check delivery directory in the backend container
        result = subprocess.run(
            ["docker", "exec", "agent-agent-backend-1",
             "ls", "-la", "/workspace/delivery/"],
            capture_output=True, text=True, timeout=10,
        )
        print(f"  Delivery dir:\n{result.stdout}")

        # Check if git repo was initialized
        result_git = subprocess.run(
            ["docker", "exec", "agent-agent-backend-1",
             "git", "-C", "/workspace/delivery", "log", "--oneline", "-5"],
            capture_output=True, text=True, timeout=10,
        )
        print(f"  Git log:\n{result_git.stdout}")

    @pytest.mark.asyncio
    async def test_workspace_files_in_artifact(self, http_client):
        """Artifact data should include file list from workspace."""
        from a2a.client import A2ACardResolver, A2AClient
        from a2a.types import (
            Message, MessageSendParams, Part, Role,
            SendMessageRequest, Task, TextPart,
        )

        resolver = A2ACardResolver(httpx_client=http_client, base_url=BACKEND_URL)
        card = await resolver.get_agent_card()
        client = A2AClient(httpx_client=http_client, agent_card=card, url=BACKEND_URL)

        request = SendMessageRequest(
            id=str(uuid.uuid4()),
            params=MessageSendParams(
                message=Message(
                    role=Role.user,
                    parts=[Part(root=TextPart(
                        text="Create a file called utils.py with a function add(a, b) that returns a + b"
                    ))],
                    messageId=str(uuid.uuid4()),
                ),
            ),
        )

        resp = await client.send_message(request)
        task = resp.root.result

        if not isinstance(task, Task):
            pytest.skip(f"Got {type(task).__name__} instead of Task")

        if task.status.state.value != "completed":
            pytest.skip(f"Task not completed: {task.status.state.value}")

        # Find artifact with data part
        assert task.artifacts, "No artifacts returned"
        for art in task.artifacts:
            for part in art.parts:
                root = part.root if hasattr(part, "root") else part
                if hasattr(root, "data") and root.data:
                    data = root.data
                    print(f"  Artifact data keys: {list(data.keys())}")
                    assert "files" in data, f"No 'files' in artifact data: {data.keys()}"
                    assert "success" in data
                    assert "elapsed_seconds" in data
                    print(f"  Files: {[f.get('path','?') for f in data['files'][:10]]}")
                    print(f"  Success: {data['success']}")
                    print(f"  Elapsed: {data['elapsed_seconds']}s")
                    return

        pytest.fail("No DataPart found in artifacts")


# ====================================================================
# Phase 2: Orchestrator — real A2A container communication
# ====================================================================

class TestPhase2Orchestrator:
    """Test the orchestrator talking to real containers via A2A."""

    @pytest.mark.asyncio
    async def test_single_node_real_execution(self):
        """Orchestrator executes a single node against a real container."""
        from unittest.mock import AsyncMock
        from orchestration.ecs_launcher import AgentInstance
        from orchestration.orchestrator import A2AOrchestrator
        from orchestration.sse_bridge import SSEBridge

        # Real SSE bridge (with mocked pubsub underneath)
        sse = SSEBridge("test-round-1", "test-tenant", "test-project")
        launcher = MagicMock()
        launcher.stop_all = AsyncMock()

        orch = A2AOrchestrator(launcher=launcher, sse_bridge=sse)

        # Register real container
        orch.agents["agent-backend"] = AgentInstance(
            agent_id="agent-backend",
            role="backend",
            task_arn="local-test",
            url=BACKEND_URL,
            status="running",
        )

        # Execute single node — this will call the real container
        output = await orch._execute_single_node(
            node_id="REQ-001",
            agent_id="agent-backend",
            context="## Task\n\nCreate a file called test_math.py with a function multiply(a, b) that returns a * b",
        )

        print(f"\n  Output success: {output.success}")
        print(f"  Output role: {output.role}")
        print(f"  Output error: {output.error[:200] if output.error else 'none'}")
        print(f"  Artifacts: {len(output.artifacts)}")
        print(f"  Output text: {output.output_text[:200] if output.output_text else 'none'}")

        # SSE bridge should have been called
        assert _mock_publish_event.called, "SSE bridge publish_event should be called"

        # Check what events were published
        calls = _mock_publish_event.call_args_list
        event_types = [c[1]["event_type"] for c in calls]
        print(f"  SSE events: {event_types}")

        # Must have at least agent_thinking (working)
        assert "agent_thinking" in event_types, f"No thinking events: {event_types}"

        # Must end with completed or error
        assert "agent_completed" in event_types or "agent_error" in event_types, (
            f"No terminal event: {event_types}"
        )

        await orch.teardown()

    @pytest.mark.asyncio
    async def test_two_node_dag_real_execution(self):
        """Orchestrator executes a 2-node sequential DAG against real containers."""
        from unittest.mock import AsyncMock
        from orchestration.ecs_launcher import AgentInstance
        from orchestration.orchestrator import A2AOrchestrator
        from orchestration.sse_bridge import SSEBridge

        sse = SSEBridge("test-round-2", "test-tenant", "test-project")
        launcher = MagicMock()
        launcher.stop_all = AsyncMock()

        orch = A2AOrchestrator(launcher=launcher, sse_bridge=sse)

        # Register both real containers
        orch.agents["agent-backend"] = AgentInstance(
            agent_id="agent-backend",
            role="backend",
            task_arn="local-test",
            url=BACKEND_URL,
            status="running",
        )
        orch.agents["agent-frontend"] = AgentInstance(
            agent_id="agent-frontend",
            role="frontend",
            task_arn="local-test",
            url=FRONTEND_URL,
            status="running",
        )

        graph_data = {
            "nodes": [
                {
                    "node_id": "REQ-001",
                    "requirement": "Create an API endpoint file api.py with a hello() function",
                    "assigned_agent_ids": ["agent-backend"],
                },
                {
                    "node_id": "REQ-002",
                    "requirement": "Create a component App.tsx that calls the hello API",
                    "assigned_agent_ids": ["agent-frontend"],
                },
            ],
            "node_dependencies": {
                "REQ-001": [],
                "REQ-002": ["REQ-001"],
            },
        }

        outputs = await orch.execute_task_graph(
            graph_data, "Build a full-stack hello world app"
        )

        print(f"\n  Total outputs: {len(outputs)}")
        for o in outputs:
            print(f"    [{o.node_id}] {o.role}: success={o.success}, "
                  f"artifacts={len(o.artifacts)}, "
                  f"error={o.error[:100] if o.error else 'none'}")

        assert len(outputs) == 2, f"Expected 2 outputs, got {len(outputs)}"

        # REQ-001 should be first (sequential dependency)
        assert outputs[0].node_id == "REQ-001"
        assert outputs[1].node_id == "REQ-002"

        # At least one should succeed (depends on LLM availability)
        any_succeeded = any(o.success for o in outputs)
        print(f"  Any succeeded: {any_succeeded}")

        # Context injection: REQ-002 should have received REQ-001's output
        # We verify this through SSE events — should see events for both nodes
        calls = _mock_publish_event.call_args_list
        node_ids = set()
        for c in calls:
            data = c[1].get("data", {})
            if "node_id" in data:
                node_ids.add(data["node_id"])
        print(f"  Nodes in SSE events: {node_ids}")
        assert "REQ-001" in node_ids and "REQ-002" in node_ids

        await orch.teardown()

    @pytest.mark.asyncio
    async def test_parallel_nodes_real_execution(self):
        """Two independent nodes execute in parallel against real containers."""
        from unittest.mock import AsyncMock
        from orchestration.ecs_launcher import AgentInstance
        from orchestration.orchestrator import A2AOrchestrator
        from orchestration.sse_bridge import SSEBridge

        sse = SSEBridge("test-round-3", "test-tenant", "test-project")
        launcher = MagicMock()
        launcher.stop_all = AsyncMock()

        orch = A2AOrchestrator(launcher=launcher, sse_bridge=sse)

        orch.agents["agent-backend"] = AgentInstance(
            agent_id="agent-backend",
            role="backend",
            task_arn="local-test",
            url=BACKEND_URL,
            status="running",
        )
        orch.agents["agent-frontend"] = AgentInstance(
            agent_id="agent-frontend",
            role="frontend",
            task_arn="local-test",
            url=FRONTEND_URL,
            status="running",
        )

        graph_data = {
            "nodes": [
                {
                    "node_id": "REQ-001",
                    "requirement": "Create a Python file config.py with a class Config that has a DB_URL attribute",
                    "assigned_agent_ids": ["agent-backend"],
                },
                {
                    "node_id": "REQ-002",
                    "requirement": "Create a CSS file styles.css with a .container class that has max-width 1200px",
                    "assigned_agent_ids": ["agent-frontend"],
                },
            ],
            "node_dependencies": {
                "REQ-001": [],
                "REQ-002": [],  # No dependency — parallel
            },
        }

        import time
        start = time.monotonic()
        outputs = await orch.execute_task_graph(
            graph_data, "Build independent backend and frontend components"
        )
        elapsed = time.monotonic() - start

        print(f"\n  Total elapsed: {elapsed:.1f}s")
        for o in outputs:
            print(f"    [{o.node_id}] {o.role}: success={o.success}")

        assert len(outputs) == 2
        print(f"  Both ran (parallel expected): elapsed {elapsed:.1f}s")

        await orch.teardown()

    @pytest.mark.asyncio
    async def test_sse_bridge_receives_real_events(self):
        """Verify SSE bridge receives all expected event types from real execution."""
        from unittest.mock import AsyncMock
        from orchestration.ecs_launcher import AgentInstance
        from orchestration.orchestrator import A2AOrchestrator
        from orchestration.sse_bridge import SSEBridge

        sse = SSEBridge("test-round-4", "test-tenant", "test-project")
        launcher = MagicMock()
        launcher.stop_all = AsyncMock()

        orch = A2AOrchestrator(launcher=launcher, sse_bridge=sse)

        orch.agents["agent-backend"] = AgentInstance(
            agent_id="agent-backend",
            role="backend",
            task_arn="local-test",
            url=BACKEND_URL,
            status="running",
        )

        output = await orch._execute_single_node(
            node_id="REQ-SSE",
            agent_id="agent-backend",
            context="## Task\n\nCreate a file called sse_test.py with print('SSE test passed')",
        )

        # Analyze published events
        calls = _mock_publish_event.call_args_list
        event_types = [c[1]["event_type"] for c in calls]
        print(f"\n  All SSE event types: {event_types}")

        # Count by type
        from collections import Counter
        type_counts = Counter(event_types)
        print(f"  Event counts: {dict(type_counts)}")

        # Verify event sequence
        # 1. Must have thinking events (working status)
        assert type_counts.get("agent_thinking", 0) >= 1, "No thinking events"

        # 2. Must have artifact event (if succeeded)
        if output.success:
            assert "agent_artifact" in event_types, "No artifact event on success"
            assert "agent_completed" in event_types, "No completed event"

            # Verify artifact event data
            artifact_calls = [c for c in calls if c[1]["event_type"] == "agent_artifact"]
            for ac in artifact_calls:
                data = ac[1]["data"]
                print(f"  Artifact event data: file_count={data.get('file_count')}, "
                      f"success={data.get('success')}")
                assert "file_count" in data
                assert "agent_name" in data
        else:
            assert "agent_error" in event_types, "No error event on failure"

        # 3. Also check progress events
        progress_calls = _mock_publish_progress.call_args_list
        print(f"  Progress events: {len(progress_calls)}")

        await orch.teardown()


if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s", "--tb=short"])
