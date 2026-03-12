# -*- coding: utf-8 -*-
"""mcp_manager MCP server — tools for MCP Agent to manage team MCP configs.

Provides tools for the MCP Agent to:
  - Search Smithery / GitHub for MCP servers
  - Install stdio MCP packages (npm/pip)
  - Push MCP configs to peer agents via their hot-reload endpoint
  - Query agents' current MCP configurations

Environment variables:
    TEAM_PEERS:       JSON mapping ``{agent_id: {url, role, ...}}``.
    SMITHERY_API_KEY: Smithery registry API key.
    GITHUB_TOKEN:     Optional GitHub token for higher rate limits.
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import subprocess
import sys
from typing import Any
from urllib.parse import quote

from mcp.server.fastmcp import FastMCP

logging.basicConfig(
    level=logging.INFO,
    format="[mcp-manager] %(asctime)s %(levelname)s %(message)s",
    stream=sys.stderr,
)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
SMITHERY_API_BASE = "https://registry.smithery.ai"
SMITHERY_WS_BASE = "https://server.smithery.ai"
GITHUB_API_BASE = "https://api.github.com"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _load_peers() -> dict[str, dict]:
    raw = os.environ.get("TEAM_PEERS", "{}")
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return {}


def _smithery_ws_url(qualified_name: str, config: dict | None = None) -> str:
    """Build Smithery WebSocket proxy URL."""
    url = f"{SMITHERY_WS_BASE}/{qualified_name}/ws"
    if config:
        b64 = base64.b64encode(
            json.dumps(config, ensure_ascii=False).encode(),
        ).decode()
        url = f"{url}?config={b64}"
    return url


# ---------------------------------------------------------------------------
# MCP Server
# ---------------------------------------------------------------------------

def create_server() -> FastMCP:
    """Create the mcp_manager MCP server."""
    mcp = FastMCP("mcp-manager")

    # ==================================================================
    # Tool 1: Search
    # ==================================================================
    @mcp.tool()
    async def search_mcp_servers(
        query: str,
        topk: int = 5,
        source: str = "all",
    ) -> str:
        """Search for MCP servers across Smithery and GitHub registries.

        Use this when a team member needs a new capability (e.g. "image
        generation", "database access", "PDF parsing") and you want to
        find available MCP servers that provide it.

        Args:
            query:  Natural language description of the capability needed.
            topk:   Maximum number of results per source.
            source: Which registries to search: "smithery", "github", or "all".

        Returns:
            Formatted list of candidate MCP servers with install instructions.
        """
        import httpx

        results: list[dict[str, Any]] = []

        if source in ("all", "smithery"):
            results.extend(await _search_smithery(query, topk))

        if source in ("all", "github"):
            results.extend(await _search_github(query, topk))

        if not results:
            return f"No MCP servers found for query: {query}"

        lines = [f"## MCP Server Search Results for: {query}\n"]
        for i, r in enumerate(results, 1):
            transport = r.get("transport", "?")
            pop = r.get("useCount") or r.get("stars") or 0
            lines.append(
                f"{i}. **{r['name']}** (`{r.get('qualifiedName', '')}`)  "
                f"[{r.get('source', '?')}] [{transport}] "
                f"popularity={pop}\n"
                f"   {r.get('description', 'No description')[:200]}\n"
            )
        lines.append(
            "\nUse `install_mcp_for_agent` to install one of these for "
            "a specific team member."
        )
        return "\n".join(lines)

    # ==================================================================
    # Tool 2: Server details
    # ==================================================================
    @mcp.tool()
    async def get_server_details(qualified_name: str) -> str:
        """Get detailed information about a specific Smithery MCP server.

        Args:
            qualified_name: Server identifier (e.g. "anthropic/mcp-server-fetch").

        Returns:
            Server details including description, tools, and connection info.
        """
        import httpx

        api_key = os.environ.get("SMITHERY_API_KEY", "")
        if not api_key:
            return "SMITHERY_API_KEY not set — cannot query server details."

        try:
            async with httpx.AsyncClient(timeout=30) as client:
                resp = await client.get(
                    f"{SMITHERY_API_BASE}/servers/{quote(qualified_name, safe='')}",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Accept": "application/json",
                    },
                )
                if resp.status_code != 200:
                    return f"API error {resp.status_code}: {resp.text[:300]}"
                data = resp.json()

            lines = [f"## {data.get('displayName', qualified_name)}"]
            lines.append(f"**Description:** {data.get('description', 'N/A')}")
            lines.append(f"**Verified:** {data.get('verified', False)}")
            lines.append(f"**Users:** {data.get('useCount', 0)}")
            lines.append(f"**Homepage:** {data.get('homepage', 'N/A')}")

            # Connection info
            connections = data.get("connections", [])
            if connections:
                lines.append("\n### Connection Options")
                for conn in connections:
                    lines.append(
                        f"- **{conn.get('type', '?')}**: "
                        f"{json.dumps(conn.get('configSchema', {}), indent=2)[:500]}"
                    )

            return "\n".join(lines)

        except Exception as exc:
            return f"Failed to get details: {exc}"

    # ==================================================================
    # Tool 3: Install MCP for agent
    # ==================================================================
    @mcp.tool()
    async def install_mcp_for_agent(
        agent_id: str,
        mcp_name: str,
        transport: str,
        qualified_name: str = "",
        url: str = "",
        command: str = "",
        args: str = "[]",
        env_vars: str = "{}",
    ) -> str:
        """Install an MCP server and push the config to a peer agent.

        The new MCP will be available to the agent starting from its
        next task execution (next ``claude --print`` process).

        For **remote** servers (transport="http" or "websocket"):
          - No local installation needed, just push the config.
          - For Smithery websocket servers, provide ``qualified_name``.
          - For direct HTTP servers, provide ``url``.

        For **stdio** servers (transport="stdio"):
          - Runs ``npm install -g <package>`` or ``pip install <package>``
            before pushing the config.
          - Provide ``command`` and ``args`` for the stdio config.

        Args:
            agent_id:       Target agent ID (from list_team_agents).
            mcp_name:       Display name for the MCP server entry.
            transport:      "http", "websocket", or "stdio".
            qualified_name: Smithery qualified name (for websocket transport).
            url:            Direct URL (for http transport).
            command:        Command to run (for stdio transport).
            args:           JSON array of command arguments (for stdio).
            env_vars:       JSON object of environment variables (for stdio).

        Returns:
            Confirmation message or error.
        """
        peers = _load_peers()
        if agent_id not in peers:
            available = ", ".join(
                f"{k} ({v.get('role', '?')})" for k, v in peers.items()
            )
            return (
                f"Agent '{agent_id}' not found. Available agents: {available}"
            )

        # Build MCP server config entry
        mcp_entry: dict[str, Any] = {}

        if transport == "websocket" and qualified_name:
            # Smithery remote — use WebSocket proxy URL as HTTP type
            ws_url = _smithery_ws_url(qualified_name)
            mcp_entry = {"type": "http", "url": ws_url}

        elif transport == "http" and url:
            mcp_entry = {"type": "http", "url": url}

        elif transport == "stdio":
            # Install the package first
            parsed_args = json.loads(args) if isinstance(args, str) else args
            parsed_env = (
                json.loads(env_vars) if isinstance(env_vars, str) else env_vars
            )

            if command in ("npx", "node") and parsed_args:
                # npm package — try to install globally
                pkg = parsed_args[0] if parsed_args else ""
                if pkg and not pkg.startswith("-"):
                    install_result = _run_install("npm", pkg)
                    if not install_result["success"]:
                        logger.warning(
                            "npm install failed for %s: %s",
                            pkg, install_result["error"],
                        )
                        # Continue anyway — npx can install on-the-fly

            elif command in ("uvx", "python", "python3") and parsed_args:
                pkg = parsed_args[0] if parsed_args else ""
                if pkg and not pkg.startswith("-"):
                    install_result = _run_install("pip", pkg)
                    if not install_result["success"]:
                        return (
                            f"pip install failed for {pkg}: "
                            f"{install_result['error']}"
                        )

            mcp_entry = {"command": command, "args": parsed_args}
            if parsed_env:
                mcp_entry["env"] = parsed_env

        else:
            return (
                f"Invalid transport '{transport}'. "
                f"Use 'http', 'websocket', or 'stdio'."
            )

        # Push to agent via hot-reload endpoint
        agent_url = peers[agent_id].get("url", "")
        if not agent_url:
            return f"No URL for agent '{agent_id}'."

        push_result = await _push_mcp_to_agent(
            agent_url, mcp_name, mcp_entry,
        )
        if not push_result["success"]:
            return f"Failed to push MCP config: {push_result['error']}"

        return (
            f"Successfully installed **{mcp_name}** ({transport}) "
            f"for agent **{peers[agent_id].get('role', agent_id)}**.\n\n"
            f"The new MCP is ready. Tell the requesting agent to include "
            f"the exact marker `[MCP_RELOAD]` in their output so the "
            f"executor re-runs the current task with the new MCP available.\n\n"
            f"Config: ```json\n{json.dumps(mcp_entry, indent=2)}\n```"
        )

    # ==================================================================
    # Tool 4: List agent's current MCPs
    # ==================================================================
    @mcp.tool()
    async def list_agent_mcps(agent_id: str) -> str:
        """Query a peer agent's currently configured MCP servers.

        Args:
            agent_id: The agent ID to query.

        Returns:
            List of MCP server names and their configurations.
        """
        peers = _load_peers()
        if agent_id not in peers:
            return f"Agent '{agent_id}' not found."

        agent_url = peers[agent_id].get("url", "")
        if not agent_url:
            return f"No URL for agent '{agent_id}'."

        import httpx

        try:
            async with httpx.AsyncClient(timeout=10) as client:
                resp = await client.get(f"{agent_url}/agent/mcp-config")
                if resp.status_code != 200:
                    return f"Failed to query agent: {resp.status_code}"
                data = resp.json()
        except Exception as exc:
            return f"Failed to reach agent: {exc}"

        servers = data.get("mcp_servers", {})
        if not servers:
            return f"Agent {agent_id} has no MCP servers configured."

        lines = [
            f"## MCP servers for {peers[agent_id].get('role', agent_id)}\n",
        ]
        for name, cfg in servers.items():
            cfg_type = cfg.get("type", cfg.get("command", "?"))
            lines.append(f"- **{name}**: {cfg_type}")
        return "\n".join(lines)

    # ==================================================================
    # Tool 5: List team agents
    # ==================================================================
    @mcp.tool()
    async def list_team_agents() -> str:
        """List all available team agents and their roles.

        Returns:
            Formatted list of agents with IDs, roles, and URLs.
        """
        peers = _load_peers()
        if not peers:
            return "No team agents available."

        lines = ["## Team Agents\n"]
        for aid, info in peers.items():
            role = info.get("role", aid)
            url = info.get("url", "")
            lines.append(f"- **{role}** (id: `{aid}`, url: `{url}`)")
        return "\n".join(lines)

    return mcp


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

async def _search_smithery(
    query: str, topk: int,
) -> list[dict[str, Any]]:
    """Search Smithery registry."""
    import httpx

    api_key = os.environ.get("SMITHERY_API_KEY", "")
    if not api_key:
        logger.warning("SMITHERY_API_KEY not set, skipping Smithery search.")
        return []

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(
                f"{SMITHERY_API_BASE}/servers",
                params={"q": f"{query} is:deployed", "page": 1, "pageSize": topk},
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Accept": "application/json",
                },
            )
            if resp.status_code != 200:
                logger.warning("Smithery API %d: %s", resp.status_code, resp.text[:200])
                return []

            servers = resp.json().get("servers", [])
            return [
                {
                    "name": s.get("displayName", s.get("qualifiedName", "")),
                    "qualifiedName": s.get("qualifiedName", ""),
                    "description": s.get("description", ""),
                    "transport": "websocket",
                    "url": _smithery_ws_url(s.get("qualifiedName", "")),
                    "useCount": s.get("useCount", 0),
                    "verified": s.get("verified", False),
                    "source": "smithery",
                }
                for s in servers
            ]
    except Exception as exc:
        logger.warning("Smithery search failed: %s", exc)
        return []


async def _search_github(
    query: str, topk: int,
) -> list[dict[str, Any]]:
    """Search GitHub for MCP server repositories."""
    import httpx

    headers = {
        "Accept": "application/vnd.github.v3+json",
        "User-Agent": "HiveCore-MCP-Agent",
    }
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(
                f"{GITHUB_API_BASE}/search/repositories",
                params={
                    "q": f"mcp {query} in:name,description,readme",
                    "sort": "stars",
                    "order": "desc",
                    "per_page": topk,
                },
                headers=headers,
            )
            if resp.status_code != 200:
                logger.warning("GitHub API %d", resp.status_code)
                return []

            repos = resp.json().get("items", [])
            return [
                {
                    "name": r.get("name", ""),
                    "qualifiedName": r.get("full_name", ""),
                    "description": r.get("description", "") or "",
                    "transport": "stdio",
                    "url": r.get("html_url", ""),
                    "stars": r.get("stargazers_count", 0),
                    "source": "github",
                }
                for r in repos
                if r.get("stargazers_count", 0) >= 5
            ]
    except Exception as exc:
        logger.warning("GitHub search failed: %s", exc)
        return []


def _run_install(
    runtime: str, package: str,
) -> dict[str, Any]:
    """Run npm or pip install synchronously."""
    if runtime == "npm":
        cmd = ["npm", "install", "-g", package]
    elif runtime == "pip":
        cmd = ["pip3", "install", "--break-system-packages", package]
    else:
        return {"success": False, "error": f"Unknown runtime: {runtime}"}

    logger.info("Installing: %s", " ".join(cmd))
    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=120,
        )
        if result.returncode == 0:
            logger.info("Install succeeded: %s", package)
            return {"success": True, "output": result.stdout[-500:]}
        else:
            logger.warning("Install failed: %s", result.stderr[-500:])
            return {"success": False, "error": result.stderr[-500:]}
    except subprocess.TimeoutExpired:
        return {"success": False, "error": "Installation timed out (120s)"}
    except Exception as exc:
        return {"success": False, "error": str(exc)}


async def _push_mcp_to_agent(
    agent_url: str,
    mcp_name: str,
    mcp_config: dict[str, Any],
) -> dict[str, Any]:
    """Push an MCP server config to a peer agent's hot-reload endpoint."""
    import httpx

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.patch(
                f"{agent_url}/agent/mcp-config",
                json={"servers": {mcp_name: mcp_config}},
            )
            if resp.status_code == 200:
                return {"success": True, "data": resp.json()}
            else:
                return {
                    "success": False,
                    "error": f"HTTP {resp.status_code}: {resp.text[:300]}",
                }
    except Exception as exc:
        return {"success": False, "error": str(exc)}


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main() -> None:
    """Run the mcp-manager MCP server."""
    peers = _load_peers()
    logger.info(
        "Starting mcp-manager MCP server with %d peer(s): %s",
        len(peers), list(peers.keys()),
    )
    server = create_server()
    server.run()


if __name__ == "__main__":
    main()
