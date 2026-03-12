# -*- coding: utf-8 -*-
"""MCP configuration hot-reload routes for the A2A Agent Server.

Provides endpoints for the MCP Agent to dynamically update this agent's
MCP server configuration.  Changes take effect on the **next** Claude Code
CLI invocation (next task in Board mode).

Endpoints:
    GET   /agent/mcp-config  — Return current MCP server configuration.
    PATCH /agent/mcp-config  — Merge new MCP servers into the config.
"""
from __future__ import annotations

import json
import logging
import os

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/agent", tags=["mcp-config"])


def _current_mcp_config() -> dict:
    """Parse the current AGENT_MCP_CONFIG env var."""
    raw = os.environ.get("AGENT_MCP_CONFIG", "")
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return {}


@router.get("/mcp-config")
async def get_mcp_config():
    """Return this agent's current MCP server configuration.

    Returns:
        JSON with ``mcp_servers`` dict and ``raw`` JSON string.
    """
    config = _current_mcp_config()
    return {
        "mcp_servers": config.get("mcpServers", {}),
        "raw": os.environ.get("AGENT_MCP_CONFIG", ""),
    }


@router.patch("/mcp-config")
async def update_mcp_config(request: Request):
    """Merge new MCP servers into this agent's configuration.

    The new servers are added to the existing ``mcpServers`` map.
    Duplicate keys are overwritten.  The update takes effect on
    the **next** ``claude --print`` process (next board task).

    Request body::

        {
            "servers": {
                "my-new-mcp": {
                    "type": "http",
                    "url": "https://..."
                }
            }
        }

    Or for stdio MCP::

        {
            "servers": {
                "my-tool": {
                    "command": "npx",
                    "args": ["-y", "@some/mcp-server"]
                }
            }
        }

    Returns:
        Updated list of MCP server names.
    """
    try:
        body = await request.json()
    except Exception:
        return JSONResponse(
            {"error": "Invalid JSON body"}, status_code=400,
        )

    new_servers = body.get("servers", {})
    if not new_servers or not isinstance(new_servers, dict):
        return JSONResponse(
            {"error": "Body must contain 'servers' dict"}, status_code=400,
        )

    # Merge into existing config
    config = _current_mcp_config()
    existing = config.get("mcpServers", {})
    existing.update(new_servers)
    config["mcpServers"] = existing

    # Persist to env var — picked up by next claude --print process
    updated_json = json.dumps(config, ensure_ascii=False)
    os.environ["AGENT_MCP_CONFIG"] = updated_json

    role = os.environ.get("AGENT_ROLE", "?")
    logger.info(
        "[%s] MCP config updated: added %s, total %d servers",
        role,
        list(new_servers.keys()),
        len(existing),
    )

    return {
        "status": "ok",
        "added": list(new_servers.keys()),
        "all_servers": list(existing.keys()),
    }
