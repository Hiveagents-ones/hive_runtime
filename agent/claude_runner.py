# -*- coding: utf-8 -*-
"""Unified Claude Code CLI runner with observability and circuit breaker.

Single entry point for ALL Claude Code CLI invocations inside the
container — agent tasks, self-test, and acceptance validation.

Features:
    - Stream-json parsing with per-tool-call logging
    - Real-time SSE event emission (cli_activity)
    - Circuit breaker: detects repeated commands, polling loops,
      install/remove cycles → kills process, returns context
    - Idle watchdog: kills process when no stdout for too long
    - Reflection MCP auto-attachment

Usage::

    from claude_runner import ClaudeRunner, RunResult

    runner = ClaudeRunner(sse=sse_bridge)
    result = await runner.run(
        prompt="...",
        cwd="/workspace/repo",
        model="qwen3-coder-next",
        api_key="sk-...",
        base_url="https://dashscope.aliyuncs.com/apps/anthropic",
        phase="agent-sub-1",
    )
    if result.loop_detected:
        # retry with corrective context
        ...
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from collections import Counter
from dataclasses import dataclass, field
from typing import Any, Protocol

logger = logging.getLogger(__name__)

# ── Circuit breaker constants ────────────────────────────────────────
_LOOP_WINDOW = 10       # sliding window size
_LOOP_WARN_THRESHOLD = 3  # same pattern N times = soft warning
_LOOP_KILL_THRESHOLD = 4  # same pattern N times = hard kill
# Read-only curl GET/HEAD is idempotent: re-issuing it (e.g. supervisor
# port re-checks that poll the same URL until a service comes up) cannot
# cause runaway damage, so it gets a much higher tolerance in *any* phase.
_READONLY_CURL_WARN_THRESHOLD = 8
_READONLY_CURL_KILL_THRESHOLD = 12
_LOOP_RC = -2           # return code for loop kills

# B+ T2: marker prefix when final output falls back to thinking blocks
# (text branch empty, e.g. qwen3.5-plus drift). Downstream can detect
# the fallback via startswith() to distinguish from normal text.
_THINKING_FALLBACK_PREFIX = "[thinking-only fallback]\n"


# ── v102 P1.4 Layer 1: observational tool whitelist ──────────
# Tools whose sole purpose is inspecting state (no side effect,
# no code change).  When the agent invokes ONLY these, the idle
# watchdog should NOT reset its timer — we want to kill loops
# of "snapshot → screenshot → console → snapshot ..." that are
# going nowhere.
OBSERVATIONAL_TOOLS: frozenset[str] = frozenset({
    # Playwright inspection
    "mcp__playwright__browser_snapshot",
    "mcp__playwright__browser_take_screenshot",
    "mcp__playwright__browser_console_messages",
    "mcp__playwright__browser_network_requests",
    # Claude Code built-in inspection
    "Read", "Glob", "Grep",
})


# ── v102 P1.4 Layer 2: per-phase wall-clock ──────────────────
# Hard upper bound for "no real progress" time per phase.  Does
# NOT include progress time (Edit/Write/distinct Bash) — those
# reset the stall counter.  Defaults tuned from v97-v101 round
# observations.
PHASE_WALL_CLOCK: dict[str, int] = {
    # Acceptance phases (typically finite work)
    "acceptance-prep":       10 * 60,
    "code-validation":       15 * 60,
    "api-validation":        20 * 60,
    "ux-validation":         20 * 60,
    "cross-diagnosis":        5 * 60,
    "scoring":                3 * 60,
    # Consensus phases
    "consensus":             10 * 60,
    "roundtable-peer-query":  5 * 60,
    # Subtask execution (phase name is agent role in Chinese)
    "后端开发":               30 * 60,
    "前端开发":               30 * 60,
    "UI 设计师":              30 * 60,
}
_DEFAULT_WALL_CLOCK = 60 * 60


def _phase_limit(phase: str) -> int:
    """Return wall-clock limit for a phase (default 60 min)."""
    return PHASE_WALL_CLOCK.get(phase, _DEFAULT_WALL_CLOCK)


# Tools representing real progress — reset the stall counter.
CHANGING_TOOLS: frozenset[str] = frozenset({
    "Edit", "Write", "NotebookEdit",
    "TodoWrite",
    "mcp__playwright__browser_click",
    "mcp__playwright__browser_type",
    "mcp__playwright__browser_navigate",
    "mcp__playwright__browser_fill_form",
    "mcp__playwright__browser_select_option",
    "mcp__playwright__browser_press_key",
    "mcp__playwright__browser_drag",
    "mcp__playwright__browser_file_upload",
})


# ── Protocols ────────────────────────────────────────────────────────

class SSEBridge(Protocol):
    """Minimal interface for SSE event emission."""

    def on_progress(
        self, phase: str = "", *, message: str = "", **kwargs: Any,
    ) -> None: ...


class _NullSSE:
    """No-op SSE bridge when none is provided."""

    def on_progress(self, phase: str = "", **kwargs: Any) -> None:
        pass


# ── Result dataclass ─────────────────────────────────────────────────

@dataclass
class RunResult:
    """Structured result from a Claude Code CLI run."""

    text: str = ""
    return_code: int = 0
    turn_count: int = 0
    tool_count: int = 0
    elapsed: float = 0.0
    loop_reason: str = ""
    tool_history: list[dict] = field(default_factory=list)
    usage: dict[str, Any] = field(default_factory=dict)

    @property
    def success(self) -> bool:
        return self.return_code == 0

    @property
    def loop_detected(self) -> bool:
        return self.return_code == _LOOP_RC

    @property
    def idle_timeout(self) -> bool:
        return self.return_code == -1


# ── Helpers ──────────────────────────────────────────────────────────

def _format_tool_desc(tool_name: str, tool_input: dict[str, Any]) -> str:
    """Build a short human-readable description for a tool call."""
    if tool_name in ("Bash", "bash"):
        cmd = tool_input.get("command", "")
        return cmd[:300] if cmd else "执行命令"
    if tool_name in ("Read", "read"):
        return tool_input.get("file_path", "读取文件")[:200]
    if tool_name in ("Edit", "Write"):
        return tool_input.get("file_path", "编辑文件")[:200]
    if tool_name in ("Grep", "grep"):
        pattern = tool_input.get("pattern", "")
        return f"搜索: {pattern[:100]}" if pattern else "搜索文件"
    if tool_name in ("Glob",):
        return tool_input.get("pattern", "glob")[:200]
    if "TaskOutput" in tool_name:
        return tool_input.get("task_id", "poll")[:100]
    if "TaskStop" in tool_name:
        return tool_input.get("task_id", "stop")[:100]
    for v in tool_input.values():
        s = str(v)[:200]
        if s:
            return s
    return tool_name


def _normalize_bash_desc(desc: str) -> str:
    """Normalize a Bash command for loop detection.

    Strips common prefixes and formatting so that commands testing
    *different* API endpoints or parameters are not mistakenly
    flagged as identical.
    """
    import re
    # Remove leading "export VAR=VALUE && " or "export VAR=VALUE; "
    desc = re.sub(
        r'^(export\s+\w+=\S+\s*[;&]+\s*)+', '', desc,
    ).strip()
    # Remove leading inline assignments like TOKEN="..." && or PORT=xxx;
    desc = re.sub(
        r'^(\w+="[^"]*"\s*[;&]+\s*)+', '', desc,
    ).strip()
    desc = re.sub(
        r'^(\w+=\S+\s*[;&]+\s*)+', '', desc,
    ).strip()
    # Remove leading "VAR=$(cmd) && " (subshell assignment)
    desc = re.sub(
        r'^\w+=\$\([^)]+\)\s*[;&]+\s*', '', desc,
    ).strip()
    # Remove curl -w "..." (output format strings that pad commands)
    desc = re.sub(
        r'\s+-w\s+"[^"]*"', '', desc,
    ).strip()
    desc = re.sub(
        r"\s+-w\s+'[^']*'", '', desc,
    ).strip()
    # Collapse inline JWT tokens (long base64 strings)
    desc = re.sub(
        r'eyJ[A-Za-z0-9_-]{20,}[.][A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?',
        '<TOKEN>', desc,
    )
    # For curl commands, build a signature that preserves endpoint
    # AND HTTP method AND body content — otherwise CRUD tests
    # (POST /api/x with different bodies) collapse into one signature
    # and trigger circuit breaker after 4x. This was the root cause of
    # api-validation rc=-9 in round 5915128b R3.
    if 'curl' in desc[:20]:
        m = re.search(r'https?://[^\s\'"]+', desc)
        if m:
            url = m.group(0).split('?')[0]
            method_m = re.search(r'-X\s*(\w+)', desc)
            method = method_m.group(1) if method_m else "GET"
            # Match -d 'content' or -d "content" with matching quotes
            # so JSON bodies with inner quotes are captured fully
            body_m = re.search(
                r"-d\s+(['\"])((?:\\.|(?!\1).)*)\1", desc,
                re.DOTALL,
            )
            body_sig = ""
            if body_m:
                import hashlib
                body_sig = ":" + hashlib.md5(
                    body_m.group(2).encode(
                        "utf-8", errors="replace"),
                ).hexdigest()[:8]
            desc = f"curl -X{method} {url}{body_sig}"
    return desc


# Commands that are safe to repeat — never trigger circuit breaker.
# These are legitimate parts of agent workflow (multi-subtask push, etc.)
_CIRCUIT_BREAKER_WHITELIST = (
    "git push",       # per-subtask push
    "git pull",
    "git fetch",
    "git commit",
    "git status",     # commonly run before/after edits
    "git log",
    "git diff",
    "git add",
    "git remote",
    "npm install",    # different packages over iterations
    "pip install",
    "apt install",
    "apt-get install",
    "mvn ",           # maven commands vary by flags
    "gradle ",
)


def _is_whitelisted_cmd(desc: str) -> bool:
    """Return True if command is safe to repeat (never flag as loop)."""
    low = desc.lower().strip()
    return any(low.startswith(w) for w in _CIRCUIT_BREAKER_WHITELIST)


# Acceptance / validation phases MANDATE protocol-driven repetition:
# the UX validation protocol requires calling
# ``mcp__playwright__browser_network_requests`` once per flow (input args
# are constant ``include_all=False``), and API validation requires
# re-issuing read-only ``curl -XGET`` against the same endpoint to confirm
# responses. These are not runaway loops — every call returns *different*
# content (a new flow's requests, a service that went from unreachable to
# reachable). Exempting them only inside validation phases keeps the
# execution-phase loop guard fully intact.
_VALIDATION_PHASE_PREFIXES = (
    "ux-validation",
    "api-validation",
    "acceptance",
)

# Read-only verification tools that are called repeatedly *by protocol*
# during validation phases. Their inputs are identical across calls but
# their outputs differ, so identical-input loop detection produces false
# positives here.
_VALIDATION_VERIFY_TOOLS = (
    "mcp__playwright__browser_network_requests",
    "mcp__playwright__browser_snapshot",
    "mcp__playwright__browser_console_messages",
    "mcp__playwright__browser_network_request",
    # Status bookkeeping — repeating "TaskUpdate completed" is noisy but
    # harmless; killing the phase over it loses the whole report
    # (789 regression sample: api-validation killed at turn 27).
    "TaskUpdate",
)


def _is_validation_phase(phase: str) -> bool:
    """Return True if ``phase`` is an acceptance / validation phase.

    Args:
        phase (`str`):
            The runner phase label (e.g. ``"ux-validation"``,
            ``"api-validation"``, ``"acceptance_ux"``).

    Returns:
        `bool`:
            True when the phase is a validation/acceptance phase whose
            protocol mandates repeated verification calls.
    """
    low = (phase or "").lower()
    return any(low.startswith(p) for p in _VALIDATION_PHASE_PREFIXES)


def _is_readonly_curl(desc: str) -> bool:
    """Return True if ``desc`` is a read-only ``curl`` GET/HEAD command.

    A read-only request either has no ``-X`` flag (curl defaults to GET),
    an explicit ``-X GET``/``-X HEAD``, or a ``-I``/``--head`` HEAD probe,
    and carries no request body (``-d``/``--data*``/``-F``/``--form``/
    ``-T``/``--upload-file``). Such probes are re-issued by protocols that
    poll a URL until a service becomes reachable (API validation, or the
    supervisor port re-check that runs in the ordinary execution phase),
    so they must never be flagged as a runaway loop.

    Args:
        desc (`str`):
            The (already normalized) Bash command description.

    Returns:
        `bool`:
            True when the command is a read-only curl GET/HEAD.
    """
    import re
    low = desc.lower().strip()
    if not low.startswith("curl") and " curl " not in f" {low}":
        return False
    if "curl" not in low[:40]:
        return False
    # Any request body / upload makes this non-idempotent.
    if re.search(r'(?:^|\s)(?:-d|--data\S*|-f|--form|-t|--upload-file)\b',
                 low):
        return False
    method_m = re.search(r'-x\s*(\w+)', low)
    if method_m:
        return method_m.group(1).upper() in ("GET", "HEAD")
    # HEAD probe via -I / --head (no -X).
    if re.search(r'(?:^|\s)(?:-i|--head)\b', low):
        return True
    # No explicit method and no body → curl defaults to GET.
    return True


def _detect_loop(recent: list[dict], phase: str = "") -> tuple[str, str]:
    """Detect repetitive patterns in a sliding window of tool calls.

    Args:
        recent (`list[dict]`):
            Sliding window of recent tool calls, each ``{"name", "desc"}``.
        phase (`str`, optional):
            The runner phase label. In validation/acceptance phases,
            protocol-mandated verification tools (network_requests,
            snapshot, read-only curl GET) are exempted from loop
            detection because their identical inputs return different
            content every call. Execution phases keep the full guard.

    Returns:
        (severity, description) tuple where severity is one of:
        - "" (no loop)
        - "warn" (approaching loop, agent should reflect)
        - "kill" (confirmed loop, process should be terminated)
    """
    if len(recent) < _LOOP_WARN_THRESHOLD:
        return "", ""

    is_validation = _is_validation_phase(phase)

    descs = []
    for t in recent:
        d = t["desc"][:400]
        if t["name"] in ("Bash", "bash"):
            d = _normalize_bash_desc(d)
        descs.append(d[:200])

    # Pattern 1: Same command repeated N times
    # Exclude non-mutating/progress tools — these repeat naturally:
    #   Read: read-edit-read-verify is normal dev workflow
    #   TodoWrite: progress tracking updates
    #   Glob/Grep: searching is exploratory, not looping
    _BENIGN_TOOLS = (
        "TodoWrite", "Read", "read", "Glob", "Grep", "grep",
        "Write", "Edit",  # editing same file multiple times is normal
        # Playwright MCP tools: repeated calls across different pages
        # (navigate→snapshot→screenshot→console per page) are normal
        # UX validation workflow, not loops.
        "mcp__playwright__browser_console_messages",
        "mcp__playwright__browser_snapshot",
        "mcp__playwright__browser_take_screenshot",
        "mcp__playwright__browser_resize",
    )
    # Edit-aware: only count actionable tools AFTER the last Edit/Write.
    # If the agent edits code between repeated builds, those builds are
    # fix-verify cycles — not loops.
    _EDIT_TOOLS = {"Write", "Edit"}
    last_edit_idx = -1
    for i, t in enumerate(recent):
        if t["name"] in _EDIT_TOOLS:
            last_edit_idx = i
    _exempt_tools = _BENIGN_TOOLS
    if is_validation:
        _exempt_tools = _BENIGN_TOOLS + _VALIDATION_VERIFY_TOOLS
    actionable_after_edit = [
        t for i, t in enumerate(recent)
        if t["name"] not in _exempt_tools and i > last_edit_idx
    ]
    if actionable_after_edit:
        act_descs = []
        for t in actionable_after_edit:
            d = t["desc"][:400]
            if t["name"] in ("Bash", "bash"):
                d = _normalize_bash_desc(d)
            act_descs.append(d[:200])
        counts = Counter(act_descs)
        for desc, count in counts.most_common(3):
            # Skip whitelisted commands (git push/npm install/etc.)
            if _is_whitelisted_cmd(desc):
                continue
            # Read-only curl GET/HEAD is idempotent. In validation phases
            # it is fully exempt (protocol re-issues it to confirm
            # reachability). In *any* phase it gets a much higher tolerance
            # so supervisor port re-checks (which poll the same URL until a
            # service comes up, in the ordinary execution phase) are not
            # killed as loops.
            if _is_readonly_curl(desc):
                if is_validation:
                    continue
                if count >= _READONLY_CURL_KILL_THRESHOLD:
                    return "kill", f"repeated {count}x: {desc}"
                if count >= _READONLY_CURL_WARN_THRESHOLD:
                    return "warn", f"repeated {count}x: {desc}"
                continue
            if count >= _LOOP_KILL_THRESHOLD:
                return "kill", f"repeated {count}x: {desc}"
            if count >= _LOOP_WARN_THRESHOLD:
                return "warn", f"repeated {count}x: {desc}"

    # Pattern 2: TaskOutput polling same task
    polls = [t for t in recent if "TaskOutput" in t["name"]]
    if len(polls) >= _LOOP_KILL_THRESHOLD:
        targets = [t["desc"] for t in polls]
        if len(set(targets)) == 1:
            return "kill", f"polling same task {len(polls)}x: {targets[0]}"
    elif len(polls) >= _LOOP_WARN_THRESHOLD:
        targets = [t["desc"] for t in polls]
        if len(set(targets)) == 1:
            return "warn", f"polling same task {len(polls)}x: {targets[0]}"

    # Pattern 3: install → remove → install cycle
    # Only triggers when BOTH install AND remove commands appear,
    # indicating a genuine retry loop (not just installing packages).
    install_kw = ("npm install", "yarn install", "yarn add", "pnpm install")
    remove_kw = ("rm -rf", "npm cache clean", "rm -f node_modules",
                 "rm -rf node_modules")
    install_hits = sum(
        1 for d in descs if any(k in d.lower() for k in install_kw)
    )
    remove_hits = sum(
        1 for d in descs if any(k in d.lower() for k in remove_kw)
    )
    if install_hits >= 2 and remove_hits >= 2:
        return "kill", "install/remove cycle detected"

    return "", ""


def _extract_text_from_stream_json(raw_output: str) -> str:
    """Extract text content from raw stream-json output.

    Strategy: text block has priority (clean output). If no text
    block produced content (qwen3.5-plus 偶发 drift to thinking-only),
    fall back to thinking block content with a clear prefix.
    """
    texts: list[str] = []
    thinking_chunks: list[str] = []
    for line in raw_output.split("\n"):
        try:
            evt = json.loads(line)
        except (json.JSONDecodeError, ValueError):
            continue
        if evt.get("type") == "assistant" and "message" in evt:
            for block in evt["message"].get("content", []):
                if not isinstance(block, dict):
                    continue
                btype = block.get("type")
                if btype == "text":
                    t = block.get("text", "")
                    if t:
                        texts.append(t)
                elif btype == "thinking":
                    t = block.get("thinking", "")
                    if t:
                        thinking_chunks.append(t)
    if texts:
        return "\n".join(texts)
    if thinking_chunks:
        return _THINKING_FALLBACK_PREFIX + "\n".join(thinking_chunks)
    return ""


# ── Main runner ──────────────────────────────────────────────────────

class ClaudeRunner:
    """Unified Claude Code CLI runner.

    All Claude Code invocations in the container should go through this
    class to get consistent observability, circuit breaking, and idle
    watchdog behaviour.

    Args:
        sse: Optional SSE bridge for real-time event emission.
    """

    def __init__(self, *, sse: SSEBridge | None = None) -> None:
        self._sse: SSEBridge = sse or _NullSSE()

    def _build_mcp_config(
        self,
        phase: str,
        extra_mcp: str = "",
        shared_dir: str = "/workspace/shared",
    ) -> str:
        """Build MCP config JSON with reflection server.

        Merges:
        1. Global MCP servers from ``MCP_CONFIG`` env var
        2. Extra per-caller MCP servers (e.g. peer-comm, metaso)
        3. Reflection MCP server (always attached)

        Args:
            phase: Identifier for the reflection server (e.g. "acceptance").
            extra_mcp: JSON string of additional ``{"mcpServers": {...}}``.
            shared_dir: Shared directory for learnings.

        Returns:
            JSON string for ``--mcp-config``.
        """
        servers: dict[str, Any] = {}

        # 1. Global MCP servers (from container MCP_CONFIG env)
        global_mcp = os.environ.get("MCP_CONFIG", "")
        if global_mcp:
            try:
                cfg = json.loads(global_mcp)
                servers.update(cfg.get("mcpServers", {}))
            except (json.JSONDecodeError, TypeError):
                pass

        # 2. Extra per-caller MCP servers
        if extra_mcp:
            try:
                cfg = json.loads(extra_mcp)
                servers.update(cfg.get("mcpServers", {}))
            except (json.JSONDecodeError, TypeError):
                pass

        # 3. Reflection MCP (always present, may be overridden by extra)
        servers.setdefault("reflection", {
            "command": "python3",
            "args": ["-m", "reflection.server"],
            "env": {
                "AGENT_ID": phase,
                "SHARED_DIR": shared_dir,
                "TASK_START_TIME": str(time.time()),
            },
        })

        # 4. user-gate MCP (P3): human-in-the-loop confirmation. Only
        # attached on the sidecar agent path (container env carries
        # AGENT_ID) — orchestrator-side runs (acceptance, consensus)
        # must not expose it. NOTE: the orchestrator-side
        # _build_agent_mcp_config registration is dead in sidecar mode
        # (see P-G.5 comment there); THIS is the production hook.
        # AGENT_ROLE fallback: ECI sidecars historically only received
        # AGENT_ROLE, so gating solely on AGENT_ID silently disabled the
        # confirmation tool in production (project 800 r1-r4). Backend now
        # injects AGENT_ID too; this fallback keeps already-running and
        # older containers working.
        _ug_agent_id = (
            os.environ.get("AGENT_ID")
            or os.environ.get("AGENT_ROLE")
            or ""
        )
        if _ug_agent_id:
            servers.setdefault("user-gate", {
                "command": "python3",
                "args": ["-m", "user_gate.server"],
                "env": {
                    "AGENT_ID": _ug_agent_id,
                    "A2A_PORT": os.environ.get("A2A_PORT", "48001"),
                },
            })

        return json.dumps({"mcpServers": servers}, ensure_ascii=False)

    async def run(
        self,
        prompt: str,
        *,
        cwd: str,
        model: str = "",
        max_turns: int = 30,
        idle_timeout: int = 300,
        api_key: str = "",
        base_url: str = "",
        mcp_config: str = "",
        strict_mcp_config: bool = False,
        phase: str = "",
        env: dict[str, str] | None = None,
        disable_thinking: bool = False,
        on_tool_call: Any = None,
        disallowed_tools: list[str] | None = None,
        keepalive_file: str | None = None,
        sse_node: str = "",
        sse_agent: str = "",
        sse_phase: str = "",
        sse_inner_round: int = 0,
        on_raw_event: Any = None,
        _claude_cmd: str = "",
    ) -> RunResult:
        """Run Claude Code CLI and return structured result.

        Args:
            prompt: The prompt text (fed via stdin).
            cwd: Working directory for the CLI process.
            model: Model name (e.g. "qwen3-coder-next").
            max_turns: Maximum agentic turns.
            idle_timeout: Kill if no stdout for this many seconds.
            api_key: Anthropic API key.
            base_url: Anthropic base URL.
            mcp_config: Pre-built MCP config JSON. If empty, builds
                one with reflection MCP only.
            strict_mcp_config: Add Claude Code's ``--strict-mcp-config``
                flag so no MCP registrations outside ``mcp_config`` load.
            phase: Identifier for SSE events and reflection server.
            env: Extra environment variable overrides.
            disable_thinking: Set CLAUDE_CODE_DISABLE_THINKING=1.
            on_tool_call: Optional async callback(turn, name, desc, elapsed)
                called for each tool call (for A2A event emission etc).
            keepalive_file: Optional path to a JSON file the agent can
                write to request wall-clock extensions (v102 P1.4 L3).
                Re-read every 30s; format:
                ``{"extensions": [{"reason": str, "eta_seconds": int}, ...]}``.
                Budget capped at 3 extensions per phase; each applies
                ``limit = max(2 * limit, eta_seconds)``.
            sse_node: Optional SSE node_id (e.g. ``"accept-main"``). When
                set together with ``sse_agent``, every assistant text
                block is forwarded as a ``[thinking]``-prefixed
                ``on_agent_status`` working message (→
                ``agent_thinking_delta``) and every tool call as
                ``on_tool_event`` (→ ``tool_called``), so phase-scoped
                UIs (AcceptanceDrawer acts) get a live stream. The
                ``phase`` param above is the runner's own label
                (``code-validation``); ``sse_phase`` carries the
                event-facing tag (``acceptance_code``).
            sse_agent: Display agent name for the forwarded events.
            sse_phase: Event ``phase`` tag (e.g. ``acceptance_code``).
            sse_inner_round: Event ``inner_round_number`` tag.
            on_raw_event: Optional async callback(evt: dict) invoked for
                EVERY parsed stream-json event before this runner's own
                handling — for event shapes the runner ignores (e.g.
                ``user``/tool_result image blocks). Exceptions are
                swallowed.
            _claude_cmd: Internal testing override — replace the entire
                command with a custom executable (skips all flag building).

        Returns:
            RunResult with text, return code, and diagnostics.
        """
        # ── Build command ────────────────────────────────────────
        if _claude_cmd:
            # Testing override: use custom command, skip all flag building
            cmd_parts = [_claude_cmd]
        else:
            cmd_parts = [
                "claude",
                "--print",
                "--verbose",
                "--output-format", "stream-json",
                *(["--max-turns", str(max_turns)] if max_turns > 0 else []),
                "--dangerously-skip-permissions",
            ]
            # P-G aspect 装配阶段 2 真接通: load the persona subagent the
            # sidecar entrypoint wrote to ~/.claude/agents/active-persona.md.
            # Skipped when AGENT_PERSONA_ID env is unset (no persona chosen
            # for this TeamMember).
            if os.environ.get("AGENT_PERSONA_ID"):
                cmd_parts.extend(["--agent", "active-persona"])
            if model:
                cmd_parts.extend(["--model", model])
            if disallowed_tools:
                cmd_parts.extend([
                    "--disallowed-tools",
                    ",".join(disallowed_tools),
                ])

            # MCP config: use provided or build with reflection
            if not mcp_config:
                mcp_config = self._build_mcp_config(phase=phase or "cli")
            if strict_mcp_config:
                cmd_parts.append("--strict-mcp-config")
            cmd_parts.extend(["--mcp-config", mcp_config])

        # ── Build environment ────────────────────────────────────
        proc_env = {**os.environ}
        if api_key:
            proc_env["ANTHROPIC_API_KEY"] = api_key
        if base_url:
            proc_env["ANTHROPIC_BASE_URL"] = base_url
        if disable_thinking:
            proc_env["CLAUDE_CODE_DISABLE_THINKING"] = "1"
        proc_env["CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"] = "1"
        if env:
            proc_env.update(env)

        logger.info(
            "ClaudeRunner: phase=%s, model=%s, max_turns=%d, "
            "idle_timeout=%d, cwd=%s, prompt_len=%d",
            phase, model, max_turns, idle_timeout, cwd, len(prompt),
        )

        # ── Launch process ───────────────────────────────────────
        proc = await asyncio.create_subprocess_exec(
            *cmd_parts,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=cwd,
            env=proc_env,
        )
        proc.stdin.write(prompt.encode("utf-8"))
        await proc.stdin.drain()
        proc.stdin.close()

        # ── State tracking ───────────────────────────────────────
        output_lines: list[str] = []
        text_chunks: list[str] = []
        thinking_chunks: list[str] = []  # B+ T2: thinking fallback storage
        tool_history: list[dict] = []
        _recent_window: list[dict] = []
        _start = asyncio.get_event_loop().time()
        _last_activity = _start
        _turn_count = 0
        _tool_count = 0
        _loop_reason = ""
        _warned = False
        _usage: dict[str, Any] = {}

        # v102 P1.4 L2: wall-clock stall counter
        _stall_start = _start
        _recent_bash: list[str] = []   # recent bash commands for loop detection
        _BASH_REPEAT_TRIGGER = 3

        # ── Stream reader ────────────────────────────────────────
        async def _read_stream() -> None:
            nonlocal _last_activity, _turn_count, _tool_count, _loop_reason, _warned, _usage, _stall_start

            buf = b""
            while True:
                # v164 orphan-pipe guard: a background service the agent
                # started via a Bash tool (e.g. ``npx serve &`` /
                # ``node dist/index.js &``) inherits claude's stdout
                # write-end. When claude itself exits, that write-end
                # stays open in the orphaned service, so ``read()`` never
                # observes EOF and this coroutine — together with the
                # idle heartbeat — freezes forever. Bound each read with a
                # short timeout: a normal slow agent keeps the child alive
                # (returncode is None) so we simply keep waiting, but once
                # the child has exited the only reason the pipe is still
                # open is an orphaned holder → treat the process exit as
                # EOF and stop reading.
                try:
                    chunk = await asyncio.wait_for(
                        proc.stdout.read(65536), timeout=10,
                    )
                except asyncio.TimeoutError:
                    if proc.returncode is not None:
                        logger.warning(
                            "[%s] stdout pipe held open by orphaned child "
                            "process (backgrounded service), treating "
                            "process exit as EOF",
                            phase,
                        )
                        break
                    # Child still running — genuinely slow output, not a
                    # hijacked pipe. Keep waiting without resetting timers.
                    continue
                if not chunk:
                    break
                # v102 P1.4 L1: do NOT unconditionally reset idle timer
                # here — observational tools must not count as progress.
                # Resets are now applied per-event-type below (changing
                # tool_use, text, result).
                buf += chunk
                while b"\n" in buf:
                    raw_line, buf = buf.split(b"\n", 1)
                    decoded = raw_line.decode("utf-8", errors="replace").rstrip()
                    if not decoded:
                        continue
                    output_lines.append(decoded)

                    try:
                        evt = json.loads(decoded)
                    except (json.JSONDecodeError, ValueError):
                        continue

                    etype = evt.get("type", "")
                    # Generic raw-event hook: lets callers parse event
                    # shapes this runner doesn't (e.g. acceptance UX
                    # screenshot extraction from user/tool_result image
                    # blocks). Exceptions never break the stream.
                    if on_raw_event is not None:
                        try:
                            await on_raw_event(evt)
                        except Exception:
                            pass
                    if etype == "assistant" and "message" in evt:
                        msg = evt["message"]
                        for block in msg.get("content", []):
                            if not isinstance(block, dict):
                                continue

                            if block.get("type") == "tool_use":
                                _tool_count += 1
                                _turn_count += 1
                                name = block.get("name", "?")
                                desc = _format_tool_desc(
                                    name, block.get("input", {}),
                                )
                                # v102 P1.4 L1: only reset idle timer
                                # for CHANGING tools — observational
                                # tools (snapshot/screenshot/Read/...)
                                # must not count as progress.
                                if name not in OBSERVATIONAL_TOOLS:
                                    _last_activity = (
                                        asyncio.get_event_loop().time()
                                    )
                                elapsed = _last_activity - _start

                                # v102 P1.4 L2: reset stall on
                                # real progress.
                                is_progress = False
                                if name in CHANGING_TOOLS:
                                    is_progress = True
                                elif name == "Bash":
                                    cmd = str(
                                        block.get("input", {})
                                        .get("command", "")
                                    )[:200]
                                    _recent_bash.append(cmd)
                                    if len(_recent_bash) > _BASH_REPEAT_TRIGGER:
                                        _recent_bash.pop(0)
                                    # If last 3 bash commands identical → loop
                                    if not (
                                        len(_recent_bash) >= _BASH_REPEAT_TRIGGER
                                        and len(set(_recent_bash)) == 1
                                    ):
                                        is_progress = True
                                if is_progress:
                                    _stall_start = (
                                        asyncio.get_event_loop().time()
                                    )

                                # ── Log ──
                                logger.info(
                                    "[%s turn %d] %s → %s (%.0fs)",
                                    phase, _turn_count,
                                    name, desc[:120], elapsed,
                                )

                                # ── Tool history ──
                                entry = {
                                    "turn": _turn_count,
                                    "name": name,
                                    "desc": desc[:200],
                                    "elapsed": round(elapsed, 1),
                                }
                                tool_history.append(entry)

                                # ── SSE: real-time monitoring ──
                                self._sse.on_progress(
                                    phase="cli_activity",
                                    message=(
                                        f"[{phase} #{_turn_count}] "
                                        f"{name} → {desc[:80]} "
                                        f"({elapsed:.0f}s)"
                                    ),
                                )
                                # Phase-scoped tool trace for UI streams
                                # (AcceptanceDrawer Act2/Act3 操作轨迹).
                                if sse_node and sse_agent:
                                    _tool_fn = getattr(
                                        self._sse,
                                        "on_tool_event", None,
                                    )
                                    if _tool_fn is not None:
                                        try:
                                            _tool_fn(
                                                sse_node, sse_agent,
                                                name, desc[:200],
                                                subtype="tool_call",
                                                phase=sse_phase,
                                                inner_round=(
                                                    sse_inner_round
                                                ),
                                            )
                                        except Exception:
                                            pass

                                # ── Callback (for A2A events) ──
                                if on_tool_call is not None:
                                    try:
                                        await on_tool_call(
                                            _turn_count, name,
                                            desc, elapsed,
                                        )
                                    except Exception:
                                        pass

                                # ── Circuit breaker ──
                                _recent_window.append({
                                    "name": name, "desc": desc,
                                })
                                if len(_recent_window) > _LOOP_WINDOW:
                                    _recent_window.pop(0)
                                severity, reason = _detect_loop(
                                    _recent_window, phase=phase,
                                )
                                if severity == "warn" and not _warned:
                                    _warned = True
                                    logger.warning(
                                        "[%s] Circuit breaker WARNING: %s "
                                        "(turn %d, %.0fs) — "
                                        "agent has one more chance",
                                        phase, reason,
                                        _turn_count, elapsed,
                                    )
                                    self._sse.on_progress(
                                        phase="cli_activity",
                                        message=(
                                            f"⚠️ [{phase}] 循环预警: "
                                            f"{reason}，"
                                            f"请修改后再重试"
                                        ),
                                    )
                                elif severity == "kill":
                                    _loop_reason = reason
                                    logger.warning(
                                        "[%s] Circuit breaker KILL: %s "
                                        "(turn %d, %.0fs)",
                                        phase, reason,
                                        _turn_count, elapsed,
                                    )
                                    self._sse.on_progress(
                                        phase="cli_activity",
                                        message=(
                                            f"🛑 [{phase}] 循环确认: "
                                            f"{reason}，终止进程"
                                        ),
                                    )
                                    proc.kill()
                                    await proc.wait()
                                    return

                            elif block.get("type") == "text":
                                # v102 P1.4 L1: agent reasoning text
                                # counts as progress.
                                _last_activity = (
                                    asyncio.get_event_loop().time()
                                )
                                text_chunks.append(block["text"])
                                # Log agent reasoning (truncated)
                                _txt = block["text"].strip()
                                if _txt and len(_txt) > 10:
                                    logger.info(
                                        "[%s] 💭 %s",
                                        phase, _txt[:300],
                                    )
                                # Forward as [thinking] delta for
                                # phase-scoped UI streams (Acceptance
                                # Drawer). _NullSSE lacks
                                # on_agent_status → duck-type guard.
                                if _txt and sse_node and sse_agent:
                                    _status_fn = getattr(
                                        self._sse,
                                        "on_agent_status", None,
                                    )
                                    if _status_fn is not None:
                                        try:
                                            _status_fn(
                                                sse_node, sse_agent,
                                                "working",
                                                message=(
                                                    f"[{sse_agent}] "
                                                    f"[thinking]"
                                                    f"{_txt[:600]}"
                                                ),
                                                phase=sse_phase,
                                                inner_round=(
                                                    sse_inner_round
                                                ),
                                            )
                                        except Exception:
                                            pass

                            elif block.get("type") == "thinking":
                                # B+ T2: qwen3.5-plus 默认输出 [thinking, text] 双 block;
                                # 偶发 drift 到 thinking-only (no text). 单独存,
                                # final text empty 时兜底, 正常情况不污染 text 输出.
                                _last_activity = (
                                    asyncio.get_event_loop().time()
                                )
                                _thinking_text = block.get("thinking", "")
                                if _thinking_text:
                                    thinking_chunks.append(_thinking_text)
                                    logger.debug(
                                        "[%s] [thinking] %s",
                                        phase, _thinking_text[:200],
                                    )

                    elif etype == "result":
                        # v102 P1.4 L1: result events count as progress.
                        _last_activity = asyncio.get_event_loop().time()
                        # Extract token usage from the result event
                        result_usage = evt.get("usage")
                        if isinstance(result_usage, dict):
                            _usage.update(result_usage)
                            logger.info(
                                "[%s] Token usage: input=%d, output=%d",
                                phase,
                                result_usage.get("input_tokens", 0),
                                result_usage.get("output_tokens", 0),
                            )
                        # v163 A2A usage sub-bug fix: the CLI result
                        # event carries total_cost_usd as a top-level
                        # field (sibling of "usage"), not nested inside
                        # it. Capture it into _usage so downstream
                        # per-agent usage reporting (A2A metadata) has
                        # the cost alongside token counts.
                        result_cost = evt.get("total_cost_usd")
                        if result_cost is not None:
                            _usage["total_cost_usd"] = result_cost

        # ── stderr drain (v117-A2) ───────────────────────────────
        async def _drain_stderr() -> None:
            """v117-A2: read stderr to EOF so Claude CLI never blocks on a
            full pipe buffer. Log each line at DEBUG to avoid log floods."""
            if proc.stderr is None:
                return
            try:
                while True:
                    # v164 orphan-pipe guard (mirror of stdout reader):
                    # an orphaned background service can also inherit the
                    # stderr write-end. Bound each readline so a held-open
                    # pipe cannot freeze this drain past process exit.
                    try:
                        line = await asyncio.wait_for(
                            proc.stderr.readline(), timeout=10,
                        )
                    except asyncio.TimeoutError:
                        if proc.returncode is not None:
                            return  # orphan holds pipe; process exited
                        continue  # child alive → slow stderr, keep waiting
                    if not line:
                        return  # EOF
                    try:
                        decoded = line.decode("utf-8", errors="replace").rstrip()
                    except Exception:  # pylint: disable=broad-except
                        decoded = repr(line)
                    logger.debug("[v117-A2] claude-stderr: %s", decoded)
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # pylint: disable=broad-except
                logger.warning("[v117-A2] stderr drain error: %r", exc)

        # ── Idle watchdog ────────────────────────────────────────
        _watchdog_killed = False  # Flag: True only if watchdog actually killed proc

        # v102 P1.4 L3: keepalive opt-out — agent can write ETA
        # extensions to ``keepalive_file``; watchdog re-reads every
        # cycle and applies max(2 * current, eta) per extension,
        # capped at _MAX_KEEPALIVE_PER_PHASE.
        _MAX_KEEPALIVE_PER_PHASE = 3

        def _apply_keepalive(base_limit: int) -> int:
            """Extend wall-clock if agent wrote to keepalive_file."""
            if not keepalive_file:
                return base_limit
            try:
                with open(keepalive_file, encoding="utf-8") as _f:
                    data = json.load(_f)
            except (OSError, ValueError):
                return base_limit
            exts = data.get("extensions", [])[:_MAX_KEEPALIVE_PER_PHASE]
            current = base_limit
            for ext in exts:
                try:
                    eta = int(ext.get("eta_seconds", 0))
                except (TypeError, ValueError):
                    continue
                if eta <= 0:
                    continue
                current = max(2 * current, eta)
            return current

        async def _idle_watchdog() -> None:
            nonlocal _last_activity, _watchdog_killed, _stall_start
            check_count = 0
            base_wall = _phase_limit(phase)  # base; re-applied every cycle
            while proc.returncode is None:
                await asyncio.sleep(30)
                wall_limit = _apply_keepalive(base_wall)  # re-compute
                now = asyncio.get_event_loop().time()
                idle = now - _last_activity
                stall = now - _stall_start
                elapsed = now - _start
                check_count += 1
                if check_count % 4 == 0:
                    logger.info(
                        "[%s heartbeat] %.0fs elapsed, %d turns, "
                        "%d tools, idle=%ds/%ds, stall=%ds/%ds",
                        phase, elapsed, _turn_count, _tool_count,
                        int(idle), idle_timeout,
                        int(stall), wall_limit,
                    )
                if idle >= idle_timeout:
                    logger.warning(
                        "[%s] Idle for %ds (L1), killing. "
                        "%.0fs elapsed, %d turns, %d tools",
                        phase, int(idle), elapsed,
                        _turn_count, _tool_count,
                    )
                    _watchdog_killed = True
                    proc.kill()
                    await proc.wait()
                    return
                if stall >= wall_limit:
                    logger.warning(
                        "[%s] Stall for %ds >= wall-clock %ds (L2), "
                        "killing. %.0fs elapsed, %d turns, %d tools",
                        phase, int(stall), wall_limit, elapsed,
                        _turn_count, _tool_count,
                    )
                    _watchdog_killed = True
                    proc.kill()
                    await proc.wait()
                    return

        # ── v138 OS-level watchdog (independent of asyncio event loop) ─
        # Coroutine-based _idle_watchdog relies on `asyncio.sleep(30)`
        # which won't fire if any C extension (anthropic httpx,
        # subprocess pipe, etc.) holds GIL across an `await`.  v131 491
        # R2 + v137 335 ux-validation both froze >60 min with NO
        # heartbeat, NO kill log — proof that the event loop itself
        # was stuck and the coroutine watchdog was useless.
        #
        # This second watchdog runs in a real OS thread.  It compares
        # wall-clock against `_last_activity` and the absolute wall
        # limit; if either is exceeded by a wide margin, it directly
        # `proc.kill()` (synchronous), then sets a flag so the main
        # path knows it was watchdog-killed.  No await anywhere.
        import threading
        _wall_limit_t = _phase_limit(phase)
        _hard_kill_grace = 120  # extra seconds beyond watchdog's own
                                # asyncio kill before thread takes over
        _thread_killed = {"v": False}

        def _thread_watchdog():
            # Don't trust monotonic offsets across event loop /
            # threading boundaries — use time.monotonic both sides.
            import time as _time
            t0 = _time.monotonic()
            # Convert event-loop times to wall via offset captured here
            while True:
                _time.sleep(15)
                if proc.returncode is not None:
                    return
                wall_elapsed = _time.monotonic() - t0
                # Two kill conditions, both with grace window:
                #   (a) wall_elapsed > wall_limit + grace → asyncio
                #       watchdog should have fired by now; force kill.
                #   (b) wall_elapsed > 2 × idle_timeout + grace AND no
                #       turn progress recently — paranoid fallback.
                wall_grace = _wall_limit_t + _hard_kill_grace
                if wall_elapsed >= wall_grace:
                    logger.error(
                        "[%s] THREAD-WATCHDOG: wall=%ds > %ds, "
                        "asyncio watchdog stuck, force killing proc "
                        "pid=%s (turns=%d, tools=%d)",
                        phase, int(wall_elapsed), wall_grace,
                        proc.pid, _turn_count, _tool_count,
                    )
                    _thread_killed["v"] = True
                    try:
                        proc.kill()
                    except Exception as _exc:
                        logger.warning(
                            "[%s] THREAD-WATCHDOG: kill failed: %r",
                            phase, _exc,
                        )
                    return

        _thread_t = threading.Thread(
            target=_thread_watchdog, daemon=True,
            name=f"watchdog-{phase}",
        )
        _thread_t.start()

        # ── Run both tasks ───────────────────────────────────────
        read_task = asyncio.create_task(_read_stream())
        # v117-A2: drain stderr to prevent CLI pipe-full blocking
        stderr_task = asyncio.create_task(_drain_stderr())
        watchdog_task = asyncio.create_task(_idle_watchdog())

        try:
            done, pending = await asyncio.wait(
                {read_task, watchdog_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            for t in pending:
                t.cancel()
                try:
                    await t
                except (asyncio.CancelledError, Exception):
                    pass
        except Exception:
            proc.kill()
            await proc.wait()

        # ── Ensure process is finished ───────────────────────────
        if proc.returncode is None:
            try:
                await asyncio.wait_for(proc.wait(), timeout=5)
            except asyncio.TimeoutError:
                proc.kill()
                await proc.wait()

        # v117-A2: ensure stderr drain task finishes after proc exits
        if not stderr_task.done():
            try:
                await asyncio.wait_for(stderr_task, timeout=5.0)
            except (asyncio.TimeoutError, asyncio.CancelledError):
                stderr_task.cancel()

        # v164 orphan-pipe release: an orphaned background service the
        # agent started can keep the stdout/stderr write-end open past
        # process exit. Once the process has exited, force-close the
        # read-side pipe transports so their fds are released promptly
        # instead of lingering until GC (which also silenced the
        # __del__-time "Event loop is closed" noise).
        _transport = getattr(proc, "_transport", None)
        if _transport is not None:
            for _fd in (1, 2):  # stdout, stderr pipe transports
                try:
                    _pipe = _transport.get_pipe_transport(_fd)
                    if _pipe is not None:
                        _pipe.close()
                except Exception:  # pylint: disable=broad-except
                    pass

        elapsed = asyncio.get_event_loop().time() - _start
        text = "\n".join(text_chunks)
        if not text.strip():
            # First fallback: re-parse output_lines (now handles thinking too)
            text = _extract_text_from_stream_json("\n".join(output_lines))
        if not text.strip() and thinking_chunks:
            # B+ T2: live-stream thinking_chunks (set in stream loop above) —
            # final defense when both text branches found nothing.
            text = _THINKING_FALLBACK_PREFIX + "\n".join(thinking_chunks)
            logger.info(
                "[%s] result.text fallback to thinking blocks "
                "(%d chunks, %d chars)",
                phase, len(thinking_chunks), len(text),
            )

        logger.info(
            "ClaudeRunner done: phase=%s, rc=%s, %.1fs, "
            "%d turns, %d tools, %d text_chunks",
            phase, proc.returncode, elapsed,
            _turn_count, _tool_count, len(text_chunks),
        )

        # ── Determine return code ────────────────────────────────
        if _loop_reason:
            rc = _LOOP_RC
        elif _watchdog_killed or _thread_killed["v"]:
            # v138: surface thread-watchdog kill same as asyncio
            # watchdog kill so callers (acceptance) can detect this
            # mode and skip retries that would re-trigger the freeze.
            rc = -1
            if _thread_killed["v"] and not _watchdog_killed:
                logger.warning(
                    "[%s] return code -1 set by THREAD-WATCHDOG "
                    "(asyncio watchdog never fired — event loop was "
                    "frozen)",
                    phase,
                )
        else:
            rc = proc.returncode or 0

        # Enrich usage with turn/tool counts so orchestrator can track them
        _usage["num_turns"] = _turn_count
        _usage["num_tools"] = _tool_count

        return RunResult(
            text=text,
            return_code=rc,
            turn_count=_turn_count,
            tool_count=_tool_count,
            elapsed=elapsed,
            loop_reason=_loop_reason,
            tool_history=tool_history,
            usage=_usage,
        )
