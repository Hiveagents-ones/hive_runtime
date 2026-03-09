#!/bin/bash
set -e

echo "[Agent] ========================================="
echo "[Agent] HiveCore A2A Agent starting"
echo "[Agent] Role:      ${AGENT_ROLE:-developer}"
echo "[Agent] Port:      ${A2A_PORT:-8000}"
echo "[Agent] Workspace: ${WORKSPACE_DIR:-/workspace}"
echo "[Agent] ========================================="

# ── Workspace initialisation ──────────────────────────────────
DELIVERY_DIR="${WORKSPACE_DIR}/delivery"
WORKING_DIR="${WORKSPACE_DIR}/working"

sudo mkdir -p "$DELIVERY_DIR" "$WORKING_DIR" "${WORKSPACE_DIR}/assets"
sudo chown -R node:node "$DELIVERY_DIR" "$WORKING_DIR" "${WORKSPACE_DIR}/assets"

# Initialise git in delivery dir if not already present
if [ ! -d "$DELIVERY_DIR/.git" ]; then
    cd "$DELIVERY_DIR"
    git init
    git add -A 2>/dev/null || true
    git commit --allow-empty -m "Initial commit" 2>/dev/null || true
    cd "${WORKSPACE_DIR}"
fi

# Sync delivery -> working so agent starts with latest code
rsync -a --delete "$DELIVERY_DIR/" "$WORKING_DIR/" 2>/dev/null || \
    cp -a "$DELIVERY_DIR/." "$WORKING_DIR/" 2>/dev/null || true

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
