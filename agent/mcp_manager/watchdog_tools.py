# -*- coding: utf-8 -*-
"""
MCP tool: keepalive

Agent calls this to tell the ClaudeRunner wall-clock watchdog
"I'm doing something legitimately long, please don't kill me."
Each call appends an extension to
/tmp/watchdog-keepalive-<pid>.json; ClaudeRunner re-reads this
file every 30s.

Budget: max 3 extensions per phase.  File format:
{
  "extensions": [
    {"reason": "full integration test suite", "eta_seconds": 2700},
    ...
  ]
}

Registration with the agent-side MCP server is a separate wiring
step (see existing mcp_manager/ modules for the pattern); this
module currently provides the server-side primitive only.  When
the MCP tool is registered, it should call `keepalive(...)` here
and return the dict result to the agent.
"""
import json
import os
from typing import Any


KEEPALIVE_PATH_FMT = "/tmp/watchdog-keepalive-{pid}.json"
_MAX_EXTENSIONS_PER_PHASE = 3


def keepalive(reason: str, eta_seconds: int) -> dict[str, Any]:
    """Request watchdog extension.

    Args:
        reason: short human-readable reason (<80 chars)
        eta_seconds: expected remaining time for current phase

    Returns:
        {"ok": bool, "extensions": int, "message": str}
    """
    pid = os.getpid()
    path = KEEPALIVE_PATH_FMT.format(pid=pid)
    data: dict[str, Any] = {"extensions": []}
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, ValueError):
            data = {"extensions": []}
    exts = data.setdefault("extensions", [])
    if len(exts) >= _MAX_EXTENSIONS_PER_PHASE:
        return {
            "ok": False,
            "extensions": len(exts),
            "message": (
                "keepalive budget exhausted (3 extensions already "
                "used this phase) — task will be killed at current "
                "wall-clock limit."
            ),
        }
    exts.append({
        "reason": str(reason)[:80],
        "eta_seconds": max(0, int(eta_seconds)),
    })
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f)
    return {
        "ok": True,
        "extensions": len(exts),
        "message": (
            f"watchdog extended by ETA={eta_seconds}s "
            f"(budget used: {len(exts)}/3)"
        ),
    }
