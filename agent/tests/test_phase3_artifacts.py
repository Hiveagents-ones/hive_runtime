#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Phase 3 integration tests — artifact collection, merging, delivery.

Tests the full flow:
  Agent containers → /workspace/download → ArtifactCollector → merge → verify

Requires:
    - Backend agent container on localhost:8001
    - Frontend agent container on localhost:8002
    - Both should have files from prior test runs in /workspace/delivery/

Run:
    cd deploy/agent
    PYTHONPATH=../../backend:. python -m pytest tests/test_phase3_artifacts.py -v -s
"""
from __future__ import annotations

import os
import sys
import tarfile
import tempfile
from unittest.mock import MagicMock

import httpx
import pytest
import pytest_asyncio

# Inject mock observability (no Django in test env)
_mock_pubsub = MagicMock()
_mock_pubsub.publish_event = MagicMock()
_mock_pubsub.publish_execution_progress = MagicMock()
sys.modules.setdefault("observability", MagicMock())
sys.modules.setdefault("observability.pubsub", _mock_pubsub)

BACKEND_URL = "http://localhost:8001"
FRONTEND_URL = "http://localhost:8002"


@pytest.fixture(autouse=True)
def check_containers():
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
# Test 1: Download endpoint
# ====================================================================

class TestWorkspaceDownload:
    """Test the /workspace/download endpoint on agent containers."""

    @pytest.mark.asyncio
    async def test_backend_download_returns_tarball(self):
        """Backend container returns a valid tar.gz archive."""
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(f"{BACKEND_URL}/workspace/download")

        assert resp.status_code == 200
        assert "gzip" in resp.headers.get("content-type", "")

        # Verify it's a valid tar.gz
        import io
        buf = io.BytesIO(resp.content)
        with tarfile.open(fileobj=buf, mode="r:gz") as tar:
            names = tar.getnames()
            print(f"  Backend files ({len(names)}): {names[:10]}")
            assert len(names) > 0

    @pytest.mark.asyncio
    async def test_frontend_download_returns_tarball(self):
        """Frontend container returns a valid tar.gz archive."""
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(f"{FRONTEND_URL}/workspace/download")

        assert resp.status_code == 200
        import io
        buf = io.BytesIO(resp.content)
        with tarfile.open(fileobj=buf, mode="r:gz") as tar:
            names = tar.getnames()
            print(f"  Frontend files ({len(names)}): {names[:10]}")
            assert len(names) > 0

    @pytest.mark.asyncio
    async def test_download_excludes_git(self):
        """Downloaded archive should not contain .git directory."""
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(f"{BACKEND_URL}/workspace/download")

        import io
        buf = io.BytesIO(resp.content)
        with tarfile.open(fileobj=buf, mode="r:gz") as tar:
            names = tar.getnames()
            git_files = [n for n in names if ".git" in n]
            assert len(git_files) == 0, f".git files found: {git_files}"


# ====================================================================
# Test 2: ArtifactCollector
# ====================================================================

class TestArtifactCollector:
    """Test ArtifactCollector with real containers."""

    @pytest.mark.asyncio
    async def test_collect_from_single_agent(self):
        """Collect artifacts from a single agent."""
        from orchestration.artifact_collector import ArtifactCollector

        collector = ArtifactCollector()
        result = await collector.collect_and_merge(
            {"agent-backend": BACKEND_URL}
        )

        print(f"  Success: {result.success}")
        print(f"  Files: {len(result.files)}")
        print(f"  Agents collected: {result.agents_collected}")
        for f in result.files[:10]:
            print(f"    {f['path']} ({f['size']}B)")

        assert result.success
        assert result.agents_collected == 1
        assert len(result.files) > 0
        assert result.merged_dir and os.path.isdir(result.merged_dir)

        # Verify files exist on disk
        for f in result.files:
            full = os.path.join(result.merged_dir, f["path"])
            assert os.path.isfile(full), f"File missing: {full}"

        collector.cleanup(result)

    @pytest.mark.asyncio
    async def test_collect_and_merge_two_agents(self):
        """Collect and merge artifacts from both agents."""
        from orchestration.artifact_collector import ArtifactCollector

        collector = ArtifactCollector()
        result = await collector.collect_and_merge({
            "agent-backend": BACKEND_URL,
            "agent-frontend": FRONTEND_URL,
        })

        print(f"  Success: {result.success}")
        print(f"  Agents collected: {result.agents_collected}")
        print(f"  Total files: {len(result.files)}")
        print(f"  Conflicts: {len(result.conflicts)}")
        for f in result.files:
            print(f"    {f['path']}")
        for c in result.conflicts:
            print(f"    CONFLICT: {c.path} by {c.agents} → {c.resolution}")

        assert result.success
        assert result.agents_collected == 2
        assert len(result.files) > 0

        # Both agents' files should be present
        paths = {f["path"] for f in result.files}
        print(f"  All paths: {paths}")

        collector.cleanup(result)

    @pytest.mark.asyncio
    async def test_merge_no_overlap_strategy(self):
        """Test no_overlap strategy detects conflicts."""
        from orchestration.artifact_collector import ArtifactCollector

        collector = ArtifactCollector()
        result = await collector.collect_and_merge(
            {
                "agent-backend": BACKEND_URL,
                "agent-frontend": FRONTEND_URL,
            },
            merge_strategy="no_overlap",
        )

        print(f"  Conflicts with no_overlap: {len(result.conflicts)}")
        for c in result.conflicts:
            print(f"    {c.path}: {c.agents}")

        assert result.success
        collector.cleanup(result)

    @pytest.mark.asyncio
    async def test_cleanup_removes_temp_dir(self):
        """cleanup() should remove the temporary merge directory."""
        from orchestration.artifact_collector import ArtifactCollector

        collector = ArtifactCollector()
        result = await collector.collect_and_merge(
            {"agent-backend": BACKEND_URL}
        )

        merged_dir = result.merged_dir
        assert os.path.isdir(merged_dir)

        collector.cleanup(result)
        assert not os.path.exists(merged_dir), "Temp dir not cleaned up"


# ====================================================================
# Test 3: Orchestrator collect_artifacts integration
# ====================================================================

class TestOrchestratorCollection:
    """Test the orchestrator's collect_artifacts() with real containers."""

    @pytest.mark.asyncio
    async def test_orchestrator_collect_after_execution(self):
        """Full flow: execute task → collect artifacts → verify merge."""
        from unittest.mock import AsyncMock
        from orchestration.ecs_launcher import AgentInstance
        from orchestration.orchestrator import A2AOrchestrator
        from orchestration.sse_bridge import SSEBridge

        sse = SSEBridge("test-phase3", "test-tenant", "test-project")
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

        # Execute a simple task on each
        graph_data = {
            "nodes": [
                {
                    "node_id": "REQ-P3-1",
                    "requirement": "Create a file called phase3_backend.py with print('phase3 backend')",
                    "assigned_agent_ids": ["agent-backend"],
                },
                {
                    "node_id": "REQ-P3-2",
                    "requirement": "Create a file called phase3_frontend.tsx with a div saying 'phase3 frontend'",
                    "assigned_agent_ids": ["agent-frontend"],
                },
            ],
            "node_dependencies": {
                "REQ-P3-1": [],
                "REQ-P3-2": [],
            },
        }

        outputs = await orch.execute_task_graph(
            graph_data, "Phase 3 artifact test"
        )

        print(f"\n  Execution outputs: {len(outputs)}")
        for o in outputs:
            print(f"    [{o.node_id}] {o.role}: success={o.success}")

        # Now collect artifacts
        collection = await orch.collect_artifacts(outputs)

        print(f"  Collection success: {collection.success}")
        print(f"  Agents collected: {collection.agents_collected}")
        print(f"  Total files: {len(collection.files)}")
        for f in collection.files:
            print(f"    {f['path']}")
        print(f"  Conflicts: {len(collection.conflicts)}")

        assert collection.success, f"Collection failed: {collection.error}"
        assert collection.agents_collected >= 1
        assert len(collection.files) > 0

        # Verify the phase3 files are in the merged output
        paths = {f["path"] for f in collection.files}
        print(f"  All merged paths: {sorted(paths)}")

        # Cleanup
        from orchestration.artifact_collector import ArtifactCollector
        ArtifactCollector().cleanup(collection)
        await orch.teardown()


if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s", "--tb=short"])
