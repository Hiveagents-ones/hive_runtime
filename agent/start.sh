#!/bin/bash
set -e

echo "[Agent] ========================================="
echo "[Agent] HiveCore A2A Agent starting"
echo "[Agent] Role:      ${AGENT_ROLE:-developer}"
echo "[Agent] Port:      ${A2A_PORT:-8000}"
echo "[Agent] Workspace: ${WORKSPACE_DIR:-/workspace}"
echo "[Agent] ========================================="

# ── Workspace initialisation ──────────────────────────────────
# The workspace may be a volume mount pre-populated by the orchestrator
# (sidecar mode) or an empty dir to be populated later (process mode).
sudo mkdir -p "${WORKSPACE_DIR}"
sudo chown -R node:node "${WORKSPACE_DIR}"

# In sidecar mode, /home/node/.claude may be a volume mount
# pre-populated by the orchestrator with skills and CLAUDE.md.
if [ -d /home/node/.claude ]; then
    sudo chown -R node:node /home/node/.claude
fi

echo "[Agent] Workspace ready"

# ── MCP config injection ──────────────────────────────────────
# In sidecar mode, orchestrator writes settings.json to the home volume.
# MCP_CONFIG env var (if set) merges into / overrides the existing file.
if [ -n "$MCP_CONFIG" ]; then
    echo "[Agent] Installing MCP config..."
    mkdir -p /home/node/.claude
    if [ -f /home/node/.claude/settings.json ]; then
        # Merge: orchestrator's settings + env override
        python3 -c "
import json, os
existing = {}
try:
    with open('/home/node/.claude/settings.json') as f:
        existing = json.load(f)
except Exception:
    pass
override = json.loads(os.environ.get('MCP_CONFIG', '{}'))
existing.update(override)
with open('/home/node/.claude/settings.json', 'w') as f:
    json.dump(existing, f, indent=2)
"
    else
        echo "$MCP_CONFIG" > /home/node/.claude/settings.json
    fi
    echo "[Agent] MCP config installed"
fi

# ── Launch A2A server ─────────────────────────────────────────
echo "[Agent] Starting A2A server on port ${A2A_PORT:-8000}..."
exec python3 -m uvicorn agent_server.main:app \
    --host 0.0.0.0 \
    --port "${A2A_PORT:-8000}" \
    --log-level info \
    --app-dir /opt/agent
