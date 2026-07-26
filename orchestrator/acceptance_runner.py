#!/usr/bin/env python3
"""Standalone acceptance runner for quick iteration testing.

Usage inside the container:
    python3 /opt/orchestrator/acceptance_runner.py /workspace/delivery

Workflow:
    1. Start HTTP server for the project
    2. Run acceptance prep + validation
    3. Print score and report
    4. Exit (container stays alive for next run)

From outside:
    # Push code into container
    docker cp ./my-project/. test-orch:/workspace/delivery/

    # Trigger acceptance
    docker exec test-orch python3 /opt/orchestrator/acceptance_runner.py /workspace/delivery
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import subprocess
import sys
import time

logging.basicConfig(
    level=logging.INFO,
    format="[acceptance] %(asctime)s %(levelname)s %(message)s",
)
logger = logging.getLogger(__name__)


class NullSSE:
    """No-op SSE bridge for standalone mode."""

    def on_progress(self, phase="", **kwargs):
        msg = kwargs.get("message", "")
        if msg:
            print(f"  [{phase}] {msg}")

    def on_agent_status(self, *args, **kwargs):
        pass

    def on_topology_update(self, *args, **kwargs):
        pass


class SimpleWorkspace:
    """Minimal workspace for acceptance validator."""

    def __init__(self, repo_dir: str):
        self.repo_dir = repo_dir

    def list_files(self, path: str) -> list[dict]:
        files = []
        for root, _, filenames in os.walk(path):
            for f in filenames:
                full = os.path.join(root, f)
                rel = os.path.relpath(full, path)
                if not rel.startswith(".git/"):
                    files.append({"path": rel})
        return files[:50]


class SimpleTaskBoard:
    """Minimal task board; multi-line requirements become one req each.

    A single-line requirement keeps the legacy single ``req-1`` shape.
    Multi-line input mirrors the production task_board granularity so
    per-requirement binary scoring (100 if passed else 0) averages
    into a meaningful req_avg instead of coin-flipping 0/100.
    """

    def __init__(self, requirement: str):
        lines = [ln.strip() for ln in requirement.splitlines() if ln.strip()]
        if len(lines) < 2:
            lines = [requirement]
        self.global_tasks = {
            f"req-{i + 1}": type("Task", (), {"description": ln})()
            for i, ln in enumerate(lines)
        }


async def start_server(code_dir: str) -> str | None:
    """Start a simple HTTP server for the project."""
    # Check if package.json exists (Node project)
    pkg = os.path.join(code_dir, "package.json")
    if os.path.exists(pkg):
        # Try npm start or vite
        proc = await asyncio.create_subprocess_shell(
            "npm install --registry https://registry.npmmirror.com 2>/dev/null; "
            "npx vite --host 0.0.0.0 --port 8080 &",
            cwd=code_dir,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        await asyncio.sleep(3)
        return "http://localhost:8080"

    # Fallback: Python HTTP server
    proc = await asyncio.create_subprocess_exec(
        "python3", "-m", "http.server", "8080",
        cwd=code_dir,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.DEVNULL,
    )
    await asyncio.sleep(1)
    return "http://localhost:8080"


async def run_acceptance(code_dir: str, requirement: str = "") -> dict:
    """Run acceptance on a code directory and return the result."""
    sys.path.insert(0, "/opt/orchestrator")
    sys.path.insert(0, "/opt/agent")

    from orchestration._acceptance import AcceptanceValidator

    if not requirement:
        requirement = "Implement the project as described in the code files."

    workspace = SimpleWorkspace(code_dir)
    sse = NullSSE()
    task_board = SimpleTaskBoard(requirement)

    # LLM config from environment
    llm_config = {
        "model": os.environ.get("ACCEPTANCE_MODEL", "qwen3.5-plus"),
        "anthropic_api_key": os.environ.get("ANTHROPIC_API_KEY", ""),
        "anthropic_base_url": os.environ.get("ANTHROPIC_BASE_URL", ""),
        "disable_thinking": True,
    }

    # P1: document deliveries need the artifact_type flag so the
    # validator routes to the content-review path (no server/UX).
    artifact_type = os.environ.get("ACCEPTANCE_ARTIFACT_TYPE", "")

    validator = AcceptanceValidator(
        config={"artifact_type": artifact_type} if artifact_type else {},
        workspace=workspace,
        sse=sse,
        task_board=task_board,
        requirement=requirement,
        shared_dir="/workspace/shared",
    )

    # Start server
    print(f"\n{'='*60}")
    print(f"Starting acceptance for: {code_dir}")
    print(f"{'='*60}\n")

    service_url = None
    if artifact_type != "document":
        service_url = await start_server(code_dir)
    if service_url:
        print(f"Service running at: {service_url}")
        validator._service_url = service_url

    # Run acceptance
    start = time.time()
    result = await validator.run(llm_config)
    elapsed = time.time() - start

    # Print result
    score = result.get("score", 0)
    status = result.get("status", "unknown")
    # Three-state: measurement_invalid carries score=None (the round was
    # never measured — validator crashed, retries exhausted).  Render
    # "N/A" instead of doing arithmetic on None.
    _score_pct = (
        f"{int(score * 100)}%" if isinstance(score, (int, float)) else "N/A"
    )
    print(f"\n{'='*60}")
    print(f"ACCEPTANCE RESULT: {status} ({_score_pct})")
    print(f"Time: {elapsed:.1f}s")
    print(f"{'='*60}")

    per_req = result.get("per_requirement", {})
    if per_req:
        print("\nPer-requirement scores:")
        for rid, info in per_req.items():
            s = info.get("score", 0) if isinstance(info, dict) else 0
            print(f"  {rid}: {int(s * 100)}%")

    recs = result.get("recommendations", [])
    if recs:
        print("\nRecommendations:")
        for r in recs[:5]:
            print(f"  - {r[:200]}")

    # Kill server
    os.system("pkill -f 'http.server 8080' 2>/dev/null || true")
    os.system("pkill -f 'vite' 2>/dev/null || true")

    return result


def main():
    code_dir = sys.argv[1] if len(sys.argv) > 1 else "/workspace/delivery"
    requirement = sys.argv[2] if len(sys.argv) > 2 else ""

    if not os.path.isdir(code_dir):
        print(f"Error: {code_dir} is not a directory")
        sys.exit(1)

    result = asyncio.run(run_acceptance(code_dir, requirement))
    score = result.get("score", 0)
    # Three-state: measurement_invalid (score=None) is not a pass — exit
    # non-zero without comparing None to a float.
    _passed = isinstance(score, (int, float)) and score >= 0.9
    sys.exit(0 if _passed else 1)


if __name__ == "__main__":
    main()
