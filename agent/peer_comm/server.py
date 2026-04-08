# -*- coding: utf-8 -*-
"""peer-comm MCP server — A2A-based inter-agent communication.

Provides tools for agents to discover and communicate with team members
using the standard Google A2A protocol.  Runs as a stdio MCP server
spawned by Claude Code via ``--mcp-config``.

Environment variables:
    TEAM_PEERS: JSON mapping ``{agent_id: {url, role, ...}}``.

Tools:
    list_peers()  — List available team members and their roles.
    ask_peer()    — Send a question to another agent via A2A and get a response.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import uuid

from mcp.server.fastmcp import FastMCP

logging.basicConfig(
    level=logging.INFO,
    format="[peer-comm] %(asctime)s %(levelname)s %(message)s",
    stream=sys.stderr,
)
logger = logging.getLogger(__name__)


def _load_peers() -> dict[str, dict]:
    """Load peers from env var or fallback file.

    In sidecar mode the orchestrator writes team_peers.json to the agent's
    home volume (~/.claude/team_peers.json) instead of passing TEAM_PEERS as
    an env var.  We try the env var first for backwards compatibility with
    ProcessLauncher mode.
    """
    raw = os.environ.get("TEAM_PEERS", "")
    if raw:
        try:
            return json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            return {}
    # Fallback: read from file written by orchestrator (sidecar mode)
    peers_file = os.path.expanduser("~/.claude/team_peers.json")
    if os.path.isfile(peers_file):
        try:
            with open(peers_file) as f:
                return json.load(f)
        except (OSError, json.JSONDecodeError):
            return {}
    return {}


def create_server() -> FastMCP:
    """Create the peer-comm MCP server."""
    mcp = FastMCP("peer-comm")

    @mcp.tool()
    async def list_peers() -> str:
        """List available team members and their roles.

        Returns:
            Formatted list of team members with their roles and IDs.
        """
        peers = _load_peers()
        if not peers:
            return "No team members available."

        lines = ["## Team Members\n"]
        for aid, info in peers.items():
            role = info.get("role", aid)
            url = info.get("url", "")
            lines.append(f"- **{role}** (id: `{aid}`, url: `{url}`)")
        return "\n".join(lines)

    @mcp.tool()
    async def ask_peer(agent_id: str, message: str) -> str:
        """Send a message to another agent via A2A protocol.

        Use this to communicate with team members. Common scenarios:

        **Asking questions:**
        - "你的 API 认证接口的请求格式是什么？"
        - "你的后端服务跑在哪个端口？"

        **Requesting fixes (the other agent will modify code and push):**
        - "验收发现 JWT_SECRET 使用了默认值，请修复并 git push"
        - "前端调用 /api/tracking/event 返回 400，请检查 event_type 字段格式"

        **Notifying about changes:**
        - "我已经修改了 API 请求格式，从 camelCase 改为 snake_case"

        The target agent will process your message in their own workspace.
        If you request a fix, they have full capability to edit files,
        rebuild, and git push.

        Args:
            agent_id: The ID of the agent (from list_peers).
            message: Your question, fix request, or notification.

        Returns:
            The agent's response text.
        """
        peers = _load_peers()
        if agent_id not in peers:
            available = ", ".join(peers.keys()) if peers else "none"
            return (
                f"Agent '{agent_id}' not found. "
                f"Available agents: {available}"
            )

        target_url = peers[agent_id].get("url", "")
        if not target_url:
            return f"No URL configured for agent '{agent_id}'."

        try:
            return await _send_a2a_query(target_url, agent_id, message)
        except Exception as exc:
            logger.warning("ask_peer failed for %s: %s", agent_id, exc)
            return f"Failed to reach agent '{agent_id}': {exc}"

    return mcp


async def _send_a2a_query(
    target_url: str, target_id: str, question: str,
) -> str:
    """Send a question to a peer agent via standard A2A protocol.

    The message includes ``metadata.type = "peer_query"`` so the target
    agent's executor routes it to a lightweight read-only handler.
    """
    import httpx
    from a2a.client import A2AClient
    from a2a.types import (
        Message,
        MessageSendParams,
        Part,
        Role,
        SendMessageRequest,
        SendMessageSuccessResponse,
        Task,
        TextPart,
    )

    my_agent_id = os.environ.get("AGENT_ID", "unknown")

    request = SendMessageRequest(
        id=str(uuid.uuid4()),
        params=MessageSendParams(
            message=Message(
                role=Role.user,
                parts=[Part(root=TextPart(text=question))],
                messageId=str(uuid.uuid4()),
                metadata={
                    "type": "peer_query",
                    "from_agent": my_agent_id,
                },
            ),
        ),
    )

    async with httpx.AsyncClient(timeout=600) as http_client:
        client = A2AClient(httpx_client=http_client, url=target_url)
        response = await client.send_message(request)

    # Extract text from response
    result = response.root
    if isinstance(result, SendMessageSuccessResponse):
        payload = result.result
        if isinstance(payload, Message):
            return _extract_response_text(payload)
        elif isinstance(payload, Task):
            # Task completed — extract from artifacts
            if payload.artifacts:
                texts = []
                for artifact in payload.artifacts:
                    for part in (artifact.parts or []):
                        root = part.root if hasattr(part, "root") else part
                        if hasattr(root, "text"):
                            texts.append(root.text)
                return "\n".join(texts) if texts else "Agent completed but returned no text."
            # Fallback to task status message
            if payload.status and payload.status.message:
                msg = payload.status.message
                root = msg.root if hasattr(msg, "root") else msg
                if hasattr(root, "text"):
                    return root.text
            return "Agent completed but returned no output."
    else:
        # Error response
        error = getattr(result, "error", None)
        if error:
            return f"A2A error: {getattr(error, 'message', str(error))}"
        return f"Unexpected response: {result}"


def _extract_response_text(message: "Message") -> str:
    """Extract text content from an A2A Message."""
    parts = []
    for part in (message.parts or []):
        root = part.root if hasattr(part, "root") else part
        if hasattr(root, "text"):
            parts.append(root.text)
    return "\n".join(parts) if parts else "No response text."


def main() -> None:
    """Run the peer-comm MCP server."""
    peers = _load_peers()
    logger.info(
        "Starting peer-comm MCP server with %d peer(s): %s",
        len(peers), list(peers.keys()),
    )
    server = create_server()
    server.run()


if __name__ == "__main__":
    main()
