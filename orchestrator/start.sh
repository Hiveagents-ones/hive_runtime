#!/bin/bash
set -e

echo "[Orchestrator] ========================================="
echo "[Orchestrator] HiveCore Container Orchestrator starting"
echo "[Orchestrator] Execution: ${EXECUTION_ROUND_ID:-unknown}"
echo "[Orchestrator] ========================================="

# ── Workspace setup ───────────────────────────────────────
sudo mkdir -p /workspace/repo /home/node/.claude
sudo chown -R node:node /workspace /home/node/.claude

# ── Git config ────────────────────────────────────────────
git config --global user.email "agent@hivecore.local"
git config --global user.name "HiveCore Agent"
git config --global init.defaultBranch main

# ── MCP config injection ─────────────────────────────────
if [ -n "$MCP_CONFIG" ]; then
    echo "[Orchestrator] Installing MCP config..."
    mkdir -p /home/node/.claude
    echo "$MCP_CONFIG" > /home/node/.claude/settings.json
fi

# ── Global CLAUDE.md — applies to ALL Claude Code CLI runs ──
# Agents, self-test, and acceptance all inherit these instructions.
# Role-specific CLAUDE.md in each clone directory supplements this.
cat > /home/node/.claude/CLAUDE.md << 'CLAUDE_EOF'
## Self-Awareness Protocol (MANDATORY)

You have a `reflection` MCP tool set. You MUST use it:

- **On start**: Call `get_learnings()` to check team experience.
- **Every 5–10 tool calls**: Call `check_status()` to track elapsed time
  and detect loops. If it warns you, ACT on the warning.
- **When stuck > 3 minutes on one problem**: Call `reflect()` before
  trying the same approach again. Reflection will help you identify
  alternative strategies.
- **When you discover something useful**: Call `record_learning()` to
  help teammates and future tasks.

### Anti-Loop Rules

- If you have attempted the same operation (install, start, download)
  **3 times** and it still fails, you MUST call `reflect()` and try a
  **fundamentally different approach** — not the same command with
  minor variations.
- If an installation is running in the background for > 5 minutes,
  kill it and run it in the **foreground** so you can see the error.
- NEVER poll a background task more than 3 times. After 3 polls,
  stop it and diagnose.

### Network Environment

You are in a **China VPC**. All downloads MUST use China mirrors.
Mirror env vars are pre-configured (npm, pip, Playwright, etc.).
If a download hangs, check that you are using the correct mirror.
CLAUDE_EOF

echo "[Orchestrator] Global CLAUDE.md installed"
echo "[Orchestrator] Workspace ready, launching orchestrator..."

# ── Launch container orchestrator ─────────────────────────
exec python3 -m orchestration.container_orchestrator
