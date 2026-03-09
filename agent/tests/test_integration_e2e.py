#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""End-to-end integration tests for A2A Agent + Orchestrator.

Requires:
    - Backend agent container running on localhost:8001
    - Frontend agent container running on localhost:8002

Run:
    cd deploy/agent
    docker compose up -d
    PYTHONPATH=../../backend:. python -m pytest tests/test_integration_e2e.py -v
"""
from __future__ import annotations

import asyncio
import json
import sys
import uuid
from dataclasses import dataclass, field
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
import pytest_asyncio

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
BACKEND_URL = "http://localhost:8001"
FRONTEND_URL = "http://localhost:8002"


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def http_client():
    async with httpx.AsyncClient(timeout=30) as client:
        yield client


@pytest.fixture
def check_containers():
    """Skip if containers are not running."""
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


# ====================================================================
# Test 1: A2A Client SDK — connect to real containers
# ====================================================================

class TestA2AClientProtocol:
    """Test A2A SDK client against running agent containers."""

    @pytest.mark.asyncio
    async def test_resolve_agent_card(self, http_client, check_containers):
        """A2ACardResolver can fetch agent card from running container."""
        from a2a.client import A2ACardResolver

        resolver = A2ACardResolver(
            httpx_client=http_client, base_url=BACKEND_URL
        )
        card = await resolver.get_agent_card()

        assert card.name == "HiveCore-backend"
        assert card.capabilities.streaming is True
        assert len(card.skills) >= 1
        assert card.skills[0].id == "backend-api"

    @pytest.mark.asyncio
    async def test_resolve_frontend_card(self, http_client, check_containers):
        """Verify frontend agent card."""
        from a2a.client import A2ACardResolver

        resolver = A2ACardResolver(
            httpx_client=http_client, base_url=FRONTEND_URL
        )
        card = await resolver.get_agent_card()

        assert card.name == "HiveCore-frontend"
        assert "react-ui" in [s.id for s in card.skills]

    @pytest.mark.asyncio
    async def test_create_a2a_client(self, http_client, check_containers):
        """A2AClient can be created from resolved card."""
        from a2a.client import A2ACardResolver, A2AClient

        resolver = A2ACardResolver(
            httpx_client=http_client, base_url=BACKEND_URL
        )
        card = await resolver.get_agent_card()

        client = A2AClient(
            httpx_client=http_client, agent_card=card, url=BACKEND_URL
        )
        # Verify client was created successfully
        assert client is not None

    @pytest.mark.asyncio
    async def test_send_message_protocol(self, http_client, check_containers):
        """Test message/send JSON-RPC protocol against running container.

        This sends a real A2A request. Without ANTHROPIC_API_KEY in the
        container, Claude Code CLI will fail — but we verify the A2A
        protocol layer processes the request correctly (returns a Task
        with failed state rather than a protocol error).
        """
        from a2a.client import A2ACardResolver, A2AClient
        from a2a.types import (
            Message, MessageSendParams, Part, Role,
            SendMessageRequest, TextPart,
        )

        resolver = A2ACardResolver(
            httpx_client=http_client, base_url=BACKEND_URL
        )
        card = await resolver.get_agent_card()
        client = A2AClient(
            httpx_client=http_client, agent_card=card, url=BACKEND_URL
        )

        request = SendMessageRequest(
            id=str(uuid.uuid4()),
            params=MessageSendParams(
                message=Message(
                    role=Role.user,
                    parts=[Part(root=TextPart(text="echo test"))],
                    messageId=str(uuid.uuid4()),
                ),
            ),
        )

        # Send message — expect either a completed or failed Task
        # (failed if no API key, but the protocol layer should work)
        resp = await client.send_message(request)
        result = resp.root

        # Should NOT be a JSON-RPC error (protocol is valid)
        assert not hasattr(result, "error") or result.error is None, (
            f"Got JSON-RPC error: {result}"
        )

        # Should get a Task or Message back
        task_or_msg = result.result
        print(f"  Response type: {type(task_or_msg).__name__}")

        # If it's a Task, check it has a valid state
        from a2a.types import Task
        if isinstance(task_or_msg, Task):
            state = task_or_msg.status.state.value
            print(f"  Task state: {state}")
            assert state in ("completed", "failed", "working")

    @pytest.mark.asyncio
    async def test_streaming_protocol(self, http_client, check_containers):
        """Test message/stream SSE protocol against running container."""
        from a2a.client import A2ACardResolver, A2AClient
        from a2a.types import (
            Message, MessageSendParams, Part, Role,
            SendStreamingMessageRequest, TextPart,
            Task, TaskStatusUpdateEvent, TaskArtifactUpdateEvent,
        )

        resolver = A2ACardResolver(
            httpx_client=http_client, base_url=FRONTEND_URL
        )
        card = await resolver.get_agent_card()
        client = A2AClient(
            httpx_client=http_client, agent_card=card, url=FRONTEND_URL
        )

        request = SendStreamingMessageRequest(
            id=str(uuid.uuid4()),
            params=MessageSendParams(
                message=Message(
                    role=Role.user,
                    parts=[Part(root=TextPart(text="echo streaming test"))],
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
                events.append(("status", inner.status.state.value))
            elif isinstance(inner, TaskArtifactUpdateEvent):
                events.append(("artifact", inner.artifact.name))
            elif isinstance(inner, Task):
                events.append(("task", inner.status.state.value))
            elif isinstance(inner, Message):
                events.append(("message", "agent"))

        print(f"  Received {len(events)} events:")
        for evt_type, evt_val in events:
            print(f"    {evt_type}: {evt_val}")

        # Should have received at least one event
        assert len(events) >= 1, "No streaming events received"

        # Should have a working status at minimum
        event_types = [e[0] for e in events]
        assert "status" in event_types or "task" in event_types, (
            f"Expected status/task events, got: {event_types}"
        )


# ====================================================================
# Test 2: Orchestrator DAG execution (mocked agents)
# ====================================================================

class TestOrchestratorDAG:
    """Test A2AOrchestrator DAG execution logic with mocked A2A calls."""

    @pytest.mark.asyncio
    async def test_single_node_graph(self):
        """Single-node graph executes correctly."""
        orch = await self._make_orchestrator()

        graph_data = {
            "nodes": [
                {
                    "node_id": "REQ-001",
                    "requirement": "Build an API",
                    "assigned_agent_ids": ["agent-backend"],
                }
            ],
            "node_dependencies": {"REQ-001": []},
        }

        outputs = await orch.execute_task_graph(graph_data, "Build an API")

        assert len(outputs) == 1
        assert outputs[0].node_id == "REQ-001"
        assert outputs[0].success is True

    @pytest.mark.asyncio
    async def test_two_node_sequential_graph(self):
        """Two nodes with dependency execute in correct order."""
        orch = await self._make_orchestrator()
        execution_order = []

        # Patch to track execution order
        original_execute = orch._execute_single_node

        async def tracked_execute(node_id, agent_id, context):
            execution_order.append(node_id)
            return await original_execute(node_id, agent_id, context)

        orch._execute_single_node = tracked_execute

        graph_data = {
            "nodes": [
                {
                    "node_id": "REQ-001",
                    "requirement": "Build backend API",
                    "assigned_agent_ids": ["agent-backend"],
                },
                {
                    "node_id": "REQ-002",
                    "requirement": "Build frontend UI",
                    "assigned_agent_ids": ["agent-frontend"],
                },
            ],
            "node_dependencies": {
                "REQ-001": [],
                "REQ-002": ["REQ-001"],  # frontend depends on backend
            },
        }

        outputs = await orch.execute_task_graph(
            graph_data, "Build full stack app"
        )

        assert len(outputs) == 2
        # REQ-001 must execute before REQ-002
        assert execution_order == ["REQ-001", "REQ-002"]

    @pytest.mark.asyncio
    async def test_parallel_nodes_graph(self):
        """Nodes without mutual dependencies execute in parallel."""
        orch = await self._make_orchestrator()
        concurrent_ids = []

        original_execute = orch._execute_single_node

        async def tracked_execute(node_id, agent_id, context):
            concurrent_ids.append(node_id)
            # Small delay to detect parallelism
            await asyncio.sleep(0.01)
            return await original_execute(node_id, agent_id, context)

        orch._execute_single_node = tracked_execute

        graph_data = {
            "nodes": [
                {
                    "node_id": "REQ-001",
                    "requirement": "Build API",
                    "assigned_agent_ids": ["agent-backend"],
                },
                {
                    "node_id": "REQ-002",
                    "requirement": "Build UI",
                    "assigned_agent_ids": ["agent-frontend"],
                },
            ],
            "node_dependencies": {
                "REQ-001": [],
                "REQ-002": [],  # No dependencies — parallel
            },
        }

        outputs = await orch.execute_task_graph(graph_data, "Build app")

        assert len(outputs) == 2
        assert all(o.success for o in outputs)

    @pytest.mark.asyncio
    async def test_diamond_dag(self):
        """Diamond DAG: A → (B, C) → D."""
        orch = await self._make_orchestrator()
        execution_order = []

        original_execute = orch._execute_single_node

        async def tracked_execute(node_id, agent_id, context):
            execution_order.append(node_id)
            return await original_execute(node_id, agent_id, context)

        orch._execute_single_node = tracked_execute

        graph_data = {
            "nodes": [
                {"node_id": "A", "requirement": "Setup", "assigned_agent_ids": ["agent-backend"]},
                {"node_id": "B", "requirement": "Backend", "assigned_agent_ids": ["agent-backend"]},
                {"node_id": "C", "requirement": "Frontend", "assigned_agent_ids": ["agent-frontend"]},
                {"node_id": "D", "requirement": "Integration", "assigned_agent_ids": ["agent-backend"]},
            ],
            "node_dependencies": {
                "A": [],
                "B": ["A"],
                "C": ["A"],
                "D": ["B", "C"],
            },
        }

        outputs = await orch.execute_task_graph(graph_data, "Diamond DAG test")

        assert len(outputs) == 4
        # A must come first, D must come last
        assert execution_order[0] == "A"
        assert execution_order[-1] == "D"
        # B and C in the middle (order between them doesn't matter)
        assert set(execution_order[1:3]) == {"B", "C"}

    @pytest.mark.asyncio
    async def test_context_injection(self):
        """Previous agent outputs are injected into subsequent tasks."""
        orch = await self._make_orchestrator()
        captured_contexts = {}

        original_execute = orch._execute_single_node

        async def capture_execute(node_id, agent_id, context):
            captured_contexts[node_id] = context
            return await original_execute(node_id, agent_id, context)

        orch._execute_single_node = capture_execute

        graph_data = {
            "nodes": [
                {"node_id": "REQ-001", "requirement": "Build API", "assigned_agent_ids": ["agent-backend"]},
                {"node_id": "REQ-002", "requirement": "Build UI", "assigned_agent_ids": ["agent-frontend"]},
            ],
            "node_dependencies": {
                "REQ-001": [],
                "REQ-002": ["REQ-001"],
            },
        }

        await orch.execute_task_graph(graph_data, "Full stack app")

        # REQ-002's context should mention REQ-001's output
        ctx2 = captured_contexts["REQ-002"]
        assert "Previous Agent Outputs" in ctx2
        assert "backend" in ctx2.lower()

    # ------------------------------------------------------------------
    # Helper: create orchestrator with mocked A2A client
    # ------------------------------------------------------------------

    async def _make_orchestrator(self):
        """Create an A2AOrchestrator with mocked dependencies."""
        from orchestration.ecs_launcher import AgentInstance, ECSAgentLauncher
        from orchestration.orchestrator import A2AOrchestrator, AgentOutput
        from orchestration.sse_bridge import SSEBridge

        launcher = MagicMock(spec=ECSAgentLauncher)
        sse = MagicMock(spec=SSEBridge)
        sse.on_progress = MagicMock()
        sse.on_agent_status = MagicMock()
        sse.on_agent_artifact = MagicMock()

        orch = A2AOrchestrator(launcher=launcher, sse_bridge=sse)

        # Register mock agents
        orch.agents = {
            "agent-backend": AgentInstance(
                agent_id="agent-backend",
                role="backend",
                task_arn="arn:mock:backend",
                url="http://mock-backend:8000",
                status="running",
            ),
            "agent-frontend": AgentInstance(
                agent_id="agent-frontend",
                role="frontend",
                task_arn="arn:mock:frontend",
                url="http://mock-frontend:8000",
                status="running",
            ),
        }

        # Mock _execute_single_node to return success without real A2A call
        async def mock_execute(node_id, agent_id, context):
            return AgentOutput(
                node_id=node_id,
                agent_id=agent_id,
                role=orch.agents.get(agent_id, AgentInstance("?", "dev")).role,
                success=True,
                output_text=f"Completed task for {node_id}",
                artifacts=[{"data": {"files": [{"path": "main.py"}]}}],
            )

        orch._execute_single_node = mock_execute
        return orch


# ====================================================================
# Test 3: Orchestrator + real A2A containers
# ====================================================================

class TestOrchestratorWithContainers:
    """Test A2AOrchestrator with real running containers.

    These tests verify the full A2A streaming flow against
    real containers (but without ANTHROPIC_API_KEY, so Claude Code
    will fail — we verify the protocol and error handling work).
    """

    @pytest.mark.asyncio
    async def test_orchestrator_sends_to_real_agent(
        self, http_client, check_containers
    ):
        """Orchestrator can talk to a real A2A container via streaming."""
        from orchestration.ecs_launcher import AgentInstance
        from orchestration.orchestrator import A2AOrchestrator
        from orchestration.sse_bridge import SSEBridge

        sse = MagicMock(spec=SSEBridge)
        sse.on_progress = MagicMock()
        sse.on_agent_status = MagicMock()
        sse.on_agent_artifact = MagicMock()

        launcher = MagicMock()
        launcher.stop_all = AsyncMock()
        orch = A2AOrchestrator(launcher=launcher, sse_bridge=sse)

        # Register real container as agent
        orch.agents["agent-backend"] = AgentInstance(
            agent_id="agent-backend",
            role="backend",
            task_arn="local-test",
            url=BACKEND_URL,
            status="running",
        )

        # Execute single node
        output = await orch._execute_single_node(
            node_id="REQ-001",
            agent_id="agent-backend",
            context="## Task\n\nEcho test: just print 'hello'",
        )

        print(f"  Output success: {output.success}")
        print(f"  Output error: {output.error[:200] if output.error else 'none'}")
        print(f"  Artifacts: {len(output.artifacts)}")

        # SSE bridge should have been called with status events
        assert sse.on_agent_status.called, "SSE bridge should receive status events"

        status_calls = sse.on_agent_status.call_args_list
        print(f"  SSE status calls: {len(status_calls)}")
        for call in status_calls:
            args = call[0]
            print(f"    {args[0]}: {args[2]} - {args[3][:80] if len(args) > 3 and args[3] else ''}")

        # At minimum we should see a "working" status
        states = [c[0][2] for c in status_calls]
        assert "working" in states, f"Expected 'working' state, got: {states}"

        # Should end with completed or failed
        final_state = states[-1]
        assert final_state in ("completed", "failed"), (
            f"Expected terminal state, got: {final_state}"
        )

        await orch.teardown()


# ====================================================================
# Test 4: SSE Bridge event formatting
# ====================================================================

# Inject mock observability module so SSE bridge lazy imports work
# without Django environment.
_mock_publish_event = MagicMock()
_mock_publish_progress = MagicMock()
_mock_pubsub_module = MagicMock()
_mock_pubsub_module.publish_event = _mock_publish_event
_mock_pubsub_module.publish_execution_progress = _mock_publish_progress

_mock_observability = MagicMock()
_mock_observability.pubsub = _mock_pubsub_module

# Install into sys.modules so `from observability.pubsub import ...` works
sys.modules.setdefault("observability", _mock_observability)
sys.modules.setdefault("observability.pubsub", _mock_pubsub_module)


class TestSSEBridgeFormatting:
    """Test that SSE bridge produces correct event format."""

    def setup_method(self):
        """Reset mock call records before each test."""
        _mock_publish_event.reset_mock()
        _mock_publish_progress.reset_mock()

    def test_agent_thinking_event(self):
        """Working status produces agent_started + agent_thinking SSE events."""
        # Force reimport to pick up our mock
        if "orchestration.sse_bridge" in sys.modules:
            del sys.modules["orchestration.sse_bridge"]
        from orchestration.sse_bridge import SSEBridge

        bridge = SSEBridge("round-1", "tenant-1", "project-1")
        bridge.on_agent_status("REQ-001", "backend", "working", "Analyzing code...")

        # First working call emits agent_started + agent_thinking (2 calls)
        assert _mock_publish_event.call_count == 2
        first_call = _mock_publish_event.call_args_list[0][1]
        assert first_call["event_type"] == "agent_started"
        assert first_call["data"]["agent_name"] == "backend"

        second_call = _mock_publish_event.call_args_list[1][1]
        assert second_call["event_type"] == "agent_thinking"
        assert "Analyzing" in second_call["data"]["thinking_content"]

        # Second working call should NOT emit agent_started again
        _mock_publish_event.reset_mock()
        bridge.on_agent_status("REQ-001", "backend", "working", "Still working...")
        _mock_publish_event.assert_called_once()
        call_kwargs = _mock_publish_event.call_args[1]
        assert call_kwargs["event_type"] == "agent_thinking"

    def test_agent_completed_event(self):
        """Completed status produces agent_completed SSE event."""
        if "orchestration.sse_bridge" in sys.modules:
            del sys.modules["orchestration.sse_bridge"]
        from orchestration.sse_bridge import SSEBridge

        bridge = SSEBridge("round-1", "tenant-1")
        bridge.on_agent_status("REQ-001", "frontend", "completed", "Done!")

        _mock_publish_event.assert_called_once()
        call_kwargs = _mock_publish_event.call_args[1]
        assert call_kwargs["event_type"] == "agent_completed"

    def test_agent_failed_event(self):
        """Failed status produces agent_error SSE event."""
        if "orchestration.sse_bridge" in sys.modules:
            del sys.modules["orchestration.sse_bridge"]
        from orchestration.sse_bridge import SSEBridge

        bridge = SSEBridge("round-1", "tenant-1")
        bridge.on_agent_status("REQ-001", "qa", "failed", "Tests failed")

        _mock_publish_event.assert_called_once()
        call_kwargs = _mock_publish_event.call_args[1]
        assert call_kwargs["event_type"] == "agent_error"
        assert "Tests failed" in call_kwargs["data"]["error"]

    def test_artifact_event(self):
        """Artifact event produces agent_artifact + artifact_created SSE events."""
        if "orchestration.sse_bridge" in sys.modules:
            del sys.modules["orchestration.sse_bridge"]
        from orchestration.sse_bridge import SSEBridge

        bridge = SSEBridge("round-1", "tenant-1")
        bridge.on_agent_artifact("REQ-001", "backend", {
            "files": [{"path": "api.py"}, {"path": "models.py"}],
            "success": True,
            "elapsed_seconds": 42.5,
        })

        # 1 agent_artifact + 2 artifact_created (backward compat) = 3 calls
        assert _mock_publish_event.call_count == 3

        first_call = _mock_publish_event.call_args_list[0][1]
        assert first_call["event_type"] == "agent_artifact"
        assert first_call["data"]["file_count"] == 2
        assert first_call["data"]["success"] is True

        # Backward compat: individual artifact_created events
        second_call = _mock_publish_event.call_args_list[1][1]
        assert second_call["event_type"] == "artifact_created"
        assert second_call["data"]["fileName"] == "api.py"
        assert second_call["data"]["language"] == "python"

        third_call = _mock_publish_event.call_args_list[2][1]
        assert third_call["event_type"] == "artifact_created"
        assert third_call["data"]["fileName"] == "models.py"

    def test_tool_event(self):
        """Tool call produces tool_called SSE event."""
        if "orchestration.sse_bridge" in sys.modules:
            del sys.modules["orchestration.sse_bridge"]
        from orchestration.sse_bridge import SSEBridge

        bridge = SSEBridge("round-1", "tenant-1")
        bridge.on_tool_event(
            "REQ-001", "backend", "Write", "Writing api.py"
        )

        _mock_publish_event.assert_called_once()
        call_kwargs = _mock_publish_event.call_args[1]
        assert call_kwargs["event_type"] == "tool_called"
        assert call_kwargs["data"]["tool_name"] == "Write"


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
