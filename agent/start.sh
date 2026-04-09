#!/bin/bash
set -e

echo "[Agent] ========================================="
echo "[Agent] HiveCore A2A Agent starting"
echo "[Agent] Role:      ${AGENT_ROLE:-developer}"
echo "[Agent] Port:      ${A2A_PORT:-8000}"
echo "[Agent] Workspace: ${WORKSPACE_DIR:-/workspace}"
echo "[Agent] ========================================="

# ── Hot code update ───────────────────────────────────────────
# Same CODE_BUNDLE_URL as orchestrator — update /opt/agent/ code
# before starting the server. This ensures agent code matches
# orchestrator code version even when using the same base image.
if [ -n "$CODE_BUNDLE_URL" ]; then
    BUNDLE_TMP="/tmp/_code_bundle.tar.gz"
    echo "[Agent] Downloading code bundle..."
    if curl -sfL -o "$BUNDLE_TMP" "$CODE_BUNDLE_URL"; then
        sudo tar xzf "$BUNDLE_TMP" -C /opt 2>/dev/null || true
        sudo chmod -R a+rX /opt/agent /opt/packages 2>/dev/null || true
        rm -f "$BUNDLE_TMP"
        echo "[Agent] Code bundle applied"
    else
        echo "[Agent] WARNING: Failed to download code bundle, using image defaults"
    fi
fi

# ── Workspace initialisation ──────────────────────────────────
# The workspace may be a volume mount pre-populated by the orchestrator
# (sidecar mode) or an empty dir to be populated later (process mode).
sudo mkdir -p "${WORKSPACE_DIR}"
sudo chown -R node:node "${WORKSPACE_DIR}"

# In sidecar mode, shared volume is mounted at /shared (not /workspace/shared)
# to avoid ECI nested-mount issue. Create symlink for code compatibility.
if [ -d /shared ] && [ ! -e "${WORKSPACE_DIR}/shared" ]; then
    ln -sf /shared "${WORKSPACE_DIR}/shared"
    echo "[Agent] Symlinked /workspace/shared → /shared"
fi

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

# If /logs/ exists (shared log volume in sidecar mode), tee stdout
# so orchestrator can collect and upload agent logs to OSS.
LOG_DIR="/logs"
if [ -d "$LOG_DIR" ]; then
    LOG_FILE="${LOG_DIR}/agent-${AGENT_ID:-${AGENT_ROLE:-unknown}}.log"
    exec python3 -m uvicorn agent_server.main:app \
        --host 0.0.0.0 \
        --port "${A2A_PORT:-8000}" \
        --log-level info \
        --app-dir /opt/agent 2>&1 | tee "$LOG_FILE"
else
    exec python3 -m uvicorn agent_server.main:app \
        --host 0.0.0.0 \
        --port "${A2A_PORT:-8000}" \
        --log-level info \
        --app-dir /opt/agent
fi
