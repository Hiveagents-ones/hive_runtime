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

echo "[Orchestrator] Workspace ready, launching orchestrator..."

# ── Launch container orchestrator ─────────────────────────
exec python3 -m orchestration.container_orchestrator
