# -*- coding: utf-8 -*-
"""HiveCore A2A Agent Server entry point.

Starts a FastAPI-based A2A server that exposes:
  - /.well-known/agent-card.json  (agent discovery)
  - /                              (A2A JSON-RPC endpoint)
  - /health                        (ECS health check)

Configuration sources (in priority order):
  1. Agent Manifest file (AGENT_MANIFEST_PATH env var, JSON)
  2. Environment variables (AGENT_ROLE, AGENT_DESCRIPTION, etc.)
"""
from __future__ import annotations

import json
import logging
import os
import threading
from pathlib import Path

import uvicorn
from a2a.server.apps import A2AFastAPIApplication
from a2a.server.request_handlers import DefaultRequestHandler
from a2a.server.tasks import InMemoryTaskStore
from a2a.types import (
    AgentCapabilities,
    AgentCard,
    AgentSkill,
)

from .executor import HiveCoreAgentExecutor
from .mcp_routes import router as mcp_router
from .taskboard_routes import router as taskboard_router, set_board, set_wake_event

logging.basicConfig(
    level=logging.INFO,
    format="[A2A-Agent] %(asctime)s %(levelname)s %(message)s",
)
logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Configuration loading
# ---------------------------------------------------------------------------

def _load_manifest() -> dict:
    """Load agent manifest from JSON file if AGENT_MANIFEST_PATH is set.

    Manifest format:
        {
            "role": "backend",
            "description": "Backend engineer specializing in Python/Django",
            "system_prompt": "You are a backend engineer...",
            "skills": [
                {"id": "api", "name": "API Development", "tags": ["python"]}
            ],
            "model": "claude-sonnet-4-20250514",
            "max_turns": 30
        }

    Returns:
        Parsed manifest dict, or empty dict if no manifest.
    """
    manifest_path = os.environ.get("AGENT_MANIFEST_PATH", "")
    if not manifest_path:
        return {}

    path = Path(manifest_path)
    if not path.exists():
        logger.warning("Manifest file not found: %s", manifest_path)
        return {}

    try:
        with open(path, encoding="utf-8") as f:
            manifest = json.load(f)
        logger.info("Loaded agent manifest from %s", manifest_path)
        return manifest
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("Failed to load manifest %s: %s", manifest_path, exc)
        return {}


def _get_config() -> dict:
    """Merge manifest + env vars into a single config dict.

    Manifest values take precedence over env vars for keys they define.
    """
    manifest = _load_manifest()

    return {
        "role": manifest.get("role") or os.environ.get("AGENT_ROLE", "developer"),
        "description": manifest.get("description") or os.environ.get(
            "AGENT_DESCRIPTION", ""
        ),
        "system_prompt": manifest.get("system_prompt") or os.environ.get(
            "AGENT_SYSTEM_PROMPT", ""
        ),
        "skills_json": manifest.get("skills") or os.environ.get(
            "AGENT_SKILLS_JSON", "[]"
        ),
        "model": manifest.get("model") or os.environ.get("CLAUDE_CODE_MODEL", ""),
        "max_turns": manifest.get("max_turns") or int(
            os.environ.get("CLAUDE_CODE_MAX_TURNS", "30")
        ),
        "port": int(os.environ.get("A2A_PORT", "8000")),
    }


# ---------------------------------------------------------------------------
# AgentCard + Skills
# ---------------------------------------------------------------------------

def _parse_skills(skills_input: list | str, fallback_role: str) -> list[AgentSkill]:
    """Parse skills from list of dicts or JSON string.

    Falls back to a single generic skill if parsing fails.
    """
    raw = skills_input
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            raw = []

    if isinstance(raw, list) and raw:
        return [
            AgentSkill(
                id=s.get("id", fallback_role),
                name=s.get("name", fallback_role),
                description=s.get("description", ""),
                tags=s.get("tags", []),
                examples=s.get("examples", []),
            )
            for s in raw
        ]

    return [
        AgentSkill(
            id=fallback_role,
            name=fallback_role,
            description=f"HiveCore {fallback_role} agent",
            tags=[fallback_role],
        )
    ]


def build_agent_card(config: dict) -> AgentCard:
    """Construct the AgentCard advertised at /.well-known/agent-card.json."""
    role = config["role"]
    description = config["description"] or f"HiveCore {role} agent"

    # A2A SDK uses camelCase field names (Pydantic aliases)
    return AgentCard(
        name=f"HiveCore-{role}",
        description=description,
        url=f"http://0.0.0.0:{config['port']}",
        version="1.0.0",
        capabilities=AgentCapabilities(
            streaming=True,
            push_notifications=False,
        ),
        skills=_parse_skills(config["skills_json"], role),
        defaultInputModes=["text/plain", "application/json"],
        defaultOutputModes=["text/plain", "application/json"],
    )


# ---------------------------------------------------------------------------
# Application factory
# ---------------------------------------------------------------------------

def create_app():
    """Build the ASGI application."""
    # v106.1 — install Claude Code hooks for this sidecar container
    # before anything else, so every ClaudeRunner spawn picks them up.
    # v119.11 — also install /usr/local/bin/svc-* wrappers (image-pinned
    # start.sh cannot do this; see _hooks.install_svc_wrappers docstring).
    try:
        from ._hooks import (
            begin_optional_runtime_prewarm,
            ensure_supervisor_runtime,
            ensure_workspace_shared_symlink,
            finish_optional_runtime_prewarm,
            install_agent_hooks,
            install_svc_wrappers,
            prewarm_optional_runtime,
        )
        # v124: rebuild /workspace/shared → /shared symlink (ECI ws-{i}
        # mount overlay clobbers start.sh's symlink). Must run before
        # any ClaudeRunner so agents see /workspace/shared/* correctly.
        ensure_workspace_shared_symlink()
        install_agent_hooks()
        install_svc_wrappers()
    except Exception as exc:
        logger.warning("Hook install skipped: %s", exc)

    config = _get_config()

    # Inject manifest values into env so executor picks them up
    if config["system_prompt"]:
        os.environ.setdefault("AGENT_SYSTEM_PROMPT", config["system_prompt"])
    if config["model"]:
        os.environ.setdefault("CLAUDE_CODE_MODEL", config["model"])
    os.environ.setdefault("AGENT_ROLE", config["role"])

    # Create shared AgentTaskBoard + wake event for this agent
    import asyncio
    from hivecore_core.ones.task_board import AgentTaskBoard

    agent_id = os.environ.get("AGENT_ID", config["role"])
    # v117-B1: persist board to disk so OOM-triggered sidecar restart recovers state
    persist_dir = os.environ.get(
        "AGENT_BOARD_PERSIST_DIR",
        "/workspace/shared/agent_boards",
    )
    persist_path = os.path.join(persist_dir, f"{config['role']}.json")
    board = AgentTaskBoard(
        agent_id=agent_id,
        agent_name=f"HiveCore-{config['role']}",
        role=config["role"],
        persist_path=persist_path,
    )
    wake_event = asyncio.Event()
    set_board(board)
    set_wake_event(wake_event)

    agent_card = build_agent_card(config)
    task_store = InMemoryTaskStore()
    executor = HiveCoreAgentExecutor(board=board, wake_event=wake_event)
    handler = DefaultRequestHandler(executor, task_store)

    app_builder = A2AFastAPIApplication(agent_card, handler)
    app = app_builder.build()

    # --- Extra endpoints (outside A2A spec) ---

    from fastapi import FastAPI

    # The A2A builder returns a Starlette/FastAPI app; add health check.
    if isinstance(app, FastAPI):
        _add_extra_routes(app, config)
    else:
        wrapper = FastAPI()
        wrapper.mount("/", app)
        _add_extra_routes(wrapper, config)
        app = wrapper

    async def _start_supervisor_prewarm() -> None:
        # Do not await installation during ASGI startup: create_app and the
        # startup hook must both return before the A2A health listener opens.
        # svc-* keeps its own lazy _svc_ensure_supervisord fallback.
        cancel_event = threading.Event()
        app.state.runtime_prewarm_cancel_event = cancel_event

        async def _run_optional_prewarm() -> bool:
            success = False
            try:
                success = await asyncio.to_thread(
                    prewarm_optional_runtime,
                    cancel_event,
                )
                return success
            finally:
                finish_optional_runtime_prewarm(success)

        # Close the barrier synchronously before the worker thread can run.
        begin_optional_runtime_prewarm()
        app.state.supervisor_prewarm_task = asyncio.create_task(
            asyncio.to_thread(ensure_supervisor_runtime, cancel_event),
        )
        app.state.optional_runtime_prewarm_task = asyncio.create_task(
            _run_optional_prewarm(),
        )

    async def _stop_prewarm_tasks() -> None:
        cancel_event = getattr(
            app.state,
            "runtime_prewarm_cancel_event",
            None,
        )
        if cancel_event is not None:
            cancel_event.set()
        tasks = [
            task
            for task in (
                getattr(app.state, "supervisor_prewarm_task", None),
                getattr(app.state, "optional_runtime_prewarm_task", None),
            )
            if task is not None
        ]
        if not tasks:
            return
        results = await asyncio.gather(*tasks, return_exceptions=True)
        for result in results:
            if isinstance(result, BaseException):
                logger.warning("Runtime prewarm task failed: %s", result)

    app.add_event_handler("startup", _start_supervisor_prewarm)
    app.add_event_handler("shutdown", _stop_prewarm_tasks)

    logger.info(
        "A2A Agent ready: role=%s, port=%d, skills=%s",
        config["role"],
        config["port"],
        [s.id for s in agent_card.skills],
    )
    return app


def _add_extra_routes(app: "FastAPI", config: dict) -> None:
    """Add custom endpoints for ECS health checks and workspace download."""
    app.include_router(taskboard_router)
    app.include_router(mcp_router)

    @app.get("/health")
    async def health():
        return {
            "status": "ok",
            "role": config["role"],
            "model": config["model"] or "default",
        }

    @app.get("/workspace/download")
    async def download_workspace():
        """Download the delivery directory as a tar.gz archive.

        Returns the agent's completed work as a compressed tarball for
        the orchestrator to collect and merge with other agents' output.
        """
        import io
        import tarfile

        from starlette.responses import StreamingResponse

        workspace = os.environ.get("WORKSPACE_DIR", "/workspace")

        if not os.path.isdir(workspace):
            from starlette.responses import JSONResponse
            return JSONResponse(
                {"error": "No workspace directory"}, status_code=404
            )

        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w:gz") as tar:
            for root, dirs, files in os.walk(workspace):
                # Skip .git and common non-source directories
                dirs[:] = [
                    d for d in dirs
                    if d not in (".git", "node_modules", "__pycache__",
                                 ".next", "dist", "build", ".cache")
                ]
                for fname in files:
                    full_path = os.path.join(root, fname)
                    arcname = os.path.relpath(full_path, workspace)
                    tar.add(full_path, arcname=arcname)

        buf.seek(0)
        role = config["role"]
        return StreamingResponse(
            buf,
            media_type="application/gzip",
            headers={
                "Content-Disposition": f'attachment; filename="{role}-delivery.tar.gz"'
            },
        )


app = create_app()

if __name__ == "__main__":
    config = _get_config()
    uvicorn.run(
        "agent_server.main:app",
        host="0.0.0.0",
        port=config["port"],
        log_level="info",
    )
