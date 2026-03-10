#!/bin/bash
set -e

echo "[Agent] ========================================="
echo "[Agent] HiveCore A2A Agent starting"
echo "[Agent] Role:      ${AGENT_ROLE:-developer}"
echo "[Agent] Port:      ${A2A_PORT:-8000}"
echo "[Agent] Workspace: ${WORKSPACE_DIR:-/workspace}"
echo "[Agent] ========================================="

# ── Workspace initialisation ──────────────────────────────────
# The workspace is a git worktree created by the orchestrator.
# Just ensure directories exist and are writable.
sudo mkdir -p "${WORKSPACE_DIR}"
sudo chown -R node:node "${WORKSPACE_DIR}"

echo "[Agent] Workspace ready"

# ── MCP config injection ──────────────────────────────────────
# If MCP_CONFIG env var is set (JSON), write it to ~/.claude/settings.json
if [ -n "$MCP_CONFIG" ]; then
    echo "[Agent] Installing MCP config..."
    mkdir -p /home/node/.claude
    echo "$MCP_CONFIG" > /home/node/.claude/settings.json
    echo "[Agent] MCP config installed"
fi

# ── Launch A2A server ─────────────────────────────────────────
echo "[Agent] Starting A2A server on port ${A2A_PORT:-8000}..."
exec python3 -m uvicorn agent_server.main:app \
    --host 0.0.0.0 \
    --port "${A2A_PORT:-8000}" \
    --log-level info \
    --app-dir /opt/agent
