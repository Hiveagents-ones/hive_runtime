# -*- coding: utf-8 -*-
"""reflection MCP server — Agent self-awareness and shared memory.

Provides tools for agents to:
1. Track execution time and progress (self-awareness)
2. Record and retrieve learnings across tasks (shared memory)
3. Self-reflect when stuck (strategy adjustment)

Runs as a stdio MCP server spawned by Claude Code via ``--mcp-config``.

Environment variables:
    AGENT_ID:       Current agent identifier.
    SHARED_DIR:     Shared directory for cross-agent memory (default: /workspace/shared).
    TASK_START_TIME: Unix timestamp when the current task started (set by executor).

Tools:
    check_status()      — Get elapsed time, tool call count, and progress assessment.
    record_learning()   — Save a learning/experience for other agents or future tasks.
    get_learnings()     — Retrieve relevant learnings from this project.
    reflect()           — Structured self-reflection: am I stuck? should I change strategy?
"""
from __future__ import annotations

import json
import logging
import os
import sys
import time
from pathlib import Path

from mcp.server.fastmcp import FastMCP

logging.basicConfig(
    level=logging.INFO,
    format="[reflection] %(asctime)s %(levelname)s %(message)s",
    stream=sys.stderr,
)
logger = logging.getLogger(__name__)

# ── Constants ────────────────────────────────────────────────────────
MEMORY_FILE = "learnings.json"
MAX_LEARNINGS = 200


def _shared_dir() -> Path:
    """Get shared directory path."""
    return Path(os.environ.get("SHARED_DIR", "/workspace/shared"))


def _memory_path() -> Path:
    """Get path to the shared learnings file."""
    return _shared_dir() / MEMORY_FILE


def _load_learnings() -> list[dict]:
    """Load all learnings from disk."""
    path = _memory_path()
    if not path.exists():
        return []
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except (json.JSONDecodeError, OSError):
        return []


def _save_learnings(learnings: list[dict]) -> None:
    """Persist learnings to disk."""
    path = _memory_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    # Keep only the most recent entries
    if len(learnings) > MAX_LEARNINGS:
        learnings = learnings[-MAX_LEARNINGS:]
    with open(path, "w", encoding="utf-8") as f:
        json.dump(learnings, f, ensure_ascii=False, indent=2)


def _get_start_time() -> float:
    """Get task start timestamp from env or fallback to server start."""
    return float(os.environ.get("TASK_START_TIME", _SERVER_START))


# Track server start as fallback
_SERVER_START = time.time()

# Track tool call count within this MCP server session
_tool_calls: list[dict] = []


def create_server() -> FastMCP:
    """Create the reflection MCP server."""
    mcp = FastMCP("reflection")

    @mcp.tool()
    async def check_status() -> str:
        """Check your current execution status.

        Returns elapsed time, number of tool calls made (via this server),
        and a progress assessment. Call this periodically (every 5-10 tool
        calls) to maintain self-awareness.

        Returns:
            Formatted status report with time, progress, and suggestions.
        """
        now = time.time()
        start = _get_start_time()
        elapsed_sec = now - start
        elapsed_min = elapsed_sec / 60

        lines = [
            "## Execution Status",
            "",
            f"- **Elapsed time**: {elapsed_min:.1f} minutes ({elapsed_sec:.0f}s)",
            f"- **Reflection calls**: {len(_tool_calls)}",
        ]

        # Time-based warnings
        if elapsed_min > 10:
            lines.append("")
            lines.append(
                "⚠️ **You've been running for over 10 minutes.** "
                "Consider whether you're making real progress or stuck "
                "in a loop. If an installation or download is taking too "
                "long, try a different mirror or approach."
            )
        if elapsed_min > 20:
            lines.append(
                "🚨 **Over 20 minutes elapsed.** This is unusually long. "
                "Please call `reflect()` to evaluate your strategy."
            )

        # Check recent learnings for relevant tips
        learnings = _load_learnings()
        if learnings:
            recent = learnings[-5:]
            tips = [
                lr for lr in recent
                if lr.get("category") in ("warning", "tip", "error")
            ]
            if tips:
                lines.append("")
                lines.append("### Recent tips from team:")
                for tip in tips[-3:]:
                    lines.append(
                        f"- [{tip.get('category', '?')}] "
                        f"{tip.get('content', '')[:200]}"
                    )

        _tool_calls.append({"type": "check_status", "time": now})
        return "\n".join(lines)

    @mcp.tool()
    async def record_learning(
        content: str,
        category: str = "tip",
    ) -> str:
        """Record a learning or experience for the team.

        Use this when you discover something useful that other agents
        (or future tasks) should know about. Examples:

        - "npm install from registry.npmjs.org is very slow, use npmmirror"
        - "The project uses Vue 3 with Composition API"
        - "Port 3000 is already in use, use 3001 instead"

        Args:
            content: The learning to record (be specific and actionable).
            category: One of: tip, warning, error, decision, environment.
                - tip: Useful advice (e.g., "use npmmirror for npm")
                - warning: Something to watch out for
                - error: An error and how to fix it
                - decision: A project-level decision made
                - environment: Info about the runtime environment

        Returns:
            Confirmation message.
        """
        agent_id = os.environ.get("AGENT_ID", "unknown")
        learning = {
            "content": content,
            "category": category,
            "agent_id": agent_id,
            "timestamp": time.time(),
            "time_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }

        learnings = _load_learnings()

        # Deduplicate: skip if very similar content already exists
        for existing in learnings[-20:]:
            if existing.get("content", "").strip() == content.strip():
                return "This learning already exists, skipped."

        learnings.append(learning)
        _save_learnings(learnings)
        _tool_calls.append({"type": "record_learning", "time": time.time()})

        logger.info(
            "[%s] Recorded learning (%s): %s",
            agent_id, category, content[:100],
        )
        return f"Learning recorded. Total: {len(learnings)} entries."

    @mcp.tool()
    async def get_learnings(category: str = "") -> str:
        """Retrieve learnings from the shared project memory.

        Call this at the start of a task to learn from other agents'
        experiences, or periodically to check for new tips.

        Args:
            category: Filter by category (tip/warning/error/decision/
                environment). Leave empty for all.

        Returns:
            Formatted list of relevant learnings.
        """
        learnings = _load_learnings()
        if not learnings:
            return "No learnings recorded yet."

        if category:
            learnings = [
                lr for lr in learnings
                if lr.get("category") == category
            ]

        if not learnings:
            return f"No learnings found for category '{category}'."

        # Show most recent first, limit to 20
        recent = learnings[-20:]
        recent.reverse()

        lines = [f"## Project Learnings ({len(learnings)} total)", ""]
        for lr in recent:
            agent = lr.get("agent_id", "?")
            cat = lr.get("category", "?")
            content = lr.get("content", "")
            ts = lr.get("time_iso", "")
            lines.append(f"- **[{cat}]** {content}")
            lines.append(f"  _by {agent} at {ts}_")

        _tool_calls.append({"type": "get_learnings", "time": time.time()})
        return "\n".join(lines)

    @mcp.tool()
    async def reflect() -> str:
        """Perform structured self-reflection.

        Call this when you feel stuck, when an operation has failed
        multiple times, or when check_status() suggests you should.

        This tool helps you step back and evaluate:
        1. What you've been trying to do
        2. What's not working
        3. What alternative approaches exist

        Returns:
            A reflection prompt with structured questions to consider.
        """
        now = time.time()
        start = _get_start_time()
        elapsed_min = (now - start) / 60

        lines = [
            "## Self-Reflection Checkpoint",
            "",
            f"You've been working for **{elapsed_min:.1f} minutes**.",
            "",
            "Please answer these questions honestly before continuing:",
            "",
            "### 1. Progress Check",
            "- What have I accomplished so far?",
            "- Am I closer to the goal than 5 minutes ago?",
            "- Have I been repeating the same action expecting different results?",
            "",
            "### 2. Blocker Analysis",
            "- What is the specific blocker right now?",
            "- Is it a network issue? (→ try different mirror/source)",
            "- Is it a dependency issue? (→ check version compatibility)",
            "- Is it a permission issue? (→ check file/directory permissions)",
            "- Am I overcomplicating this? (→ simplify the approach)",
            "",
            "### 3. Strategy Adjustment",
            "- What alternative approaches haven't I tried?",
            "- Can I skip this step and come back later?",
            "- Should I ask a teammate via peer-comm for help?",
            "- Can I use a completely different tool/library?",
            "",
            "### Common Pitfalls in This Environment",
            "- **npm**: registry.npmjs.org is slow in this network. "
            "Always use `--registry https://registry.npmmirror.com`",
            "- **pip**: Use `-i https://pypi.tuna.tsinghua.edu.cn/simple`",
            "- **Downloads**: Prefer CDN-backed mirrors over direct GitHub releases",
            "- **Long installs**: If >3 min, kill and try a different approach",
            "",
            "After reflecting, record any insights with `record_learning()` "
            "so your teammates and future tasks can benefit.",
        ]

        _tool_calls.append({"type": "reflect", "time": now})
        logger.info(
            "Agent triggered self-reflection at %.1f min",
            elapsed_min,
        )
        return "\n".join(lines)

    return mcp


def main() -> None:
    """Run the reflection MCP server."""
    agent_id = os.environ.get("AGENT_ID", "unknown")
    logger.info(
        "Starting reflection MCP server for agent '%s', shared_dir=%s",
        agent_id, _shared_dir(),
    )
    server = create_server()
    server.run()


if __name__ == "__main__":
    main()
