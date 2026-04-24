#!/bin/bash
set -e

echo "[Agent] ========================================="
echo "[Agent] HiveCore A2A Agent starting"
echo "[Agent] Role:      ${AGENT_ROLE:-developer}"
echo "[Agent] Port:      ${A2A_PORT:-48001}"
echo "[Agent] Workspace: ${WORKSPACE_DIR:-/workspace}"
echo "[Agent] ========================================="

# ── Hot code update ───────────────────────────────────────────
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
sudo mkdir -p "${WORKSPACE_DIR}"
sudo chown -R node:node "${WORKSPACE_DIR}"

if [ -d /shared ] && [ ! -e "${WORKSPACE_DIR}/shared" ]; then
    ln -sf /shared "${WORKSPACE_DIR}/shared"
    echo "[Agent] Symlinked /workspace/shared → /shared"
fi

if [ -d /home/node/.claude ]; then
    sudo chown -R node:node /home/node/.claude
fi

echo "[Agent] Workspace ready"

# ── Service manager on $PATH ──────────────────────────────────
# /opt/skills is extracted by the hot-code bundle (or baked in image).
# Symlink svc + svc-start into /usr/local/bin so agents can call them
# directly without knowing the full skill path.
if [ -f /opt/skills/service-manager/scripts/svc.sh ]; then
    sudo chmod +x /opt/skills/service-manager/scripts/svc.sh /opt/skills/service-manager/scripts/svc-start 2>/dev/null || true
    sudo ln -sf /opt/skills/service-manager/scripts/svc.sh /usr/local/bin/svc
    [ -f /opt/skills/service-manager/scripts/svc-start ] && sudo ln -sf /opt/skills/service-manager/scripts/svc-start /usr/local/bin/svc-start
    echo "[Agent] svc / svc-start on \$PATH"
fi

# ── D4: Export consensus-agreed service ports ─────────────────
# Read /shared/services.json (written by orchestrator from consensus)
# and export <SVC>_PORT env vars so agents can use $MY_SERVICE_PORT
# rather than hardcoded defaults (express 8000 / nest 3000 / etc.)
# when starting their service.
_SVC_JSON="${WORKSPACE_DIR}/shared/services.json"
if [ -f "$_SVC_JSON" ]; then
    _AID="${AGENT_ID:-${AGENT_ROLE:-}}"
    _PORTS=$(python3 - "$_SVC_JSON" "$_AID" <<'PYEOF'
import json, sys
path, aid = sys.argv[1], sys.argv[2]
try:
    with open(path) as f:
        d = json.load(f)
except Exception:
    sys.exit(0)
out = []
primary = None
for name, svc in (d.get("services") or {}).items():
    if not isinstance(svc, dict):
        continue
    agents = svc.get("agents") or []
    port = svc.get("port")
    if not port:
        continue
    up = name.upper().replace("-", "_")
    out.append(f"{up}_PORT={port}")
    if aid and aid in agents and primary is None:
        primary = port
if primary:
    out.append(f"MY_SERVICE_PORT={primary}")
print("\n".join(out))
PYEOF
)
    if [ -n "$_PORTS" ]; then
        while IFS='=' read -r _k _v; do
            [ -z "$_k" ] && continue
            export "$_k=$_v"
            echo "[Agent] env: $_k=$_v"
        done <<< "$_PORTS"
    fi
fi

# ── Claude Code slash commands ────────────────────────────────
# Copy /opt/agent/commands/*.md → /home/node/.claude/commands/.
# Each .md registers a slash command. E.g. commands/verify.md →
# type "/verify" in the prompt, Claude Code reads this file.
if [ -d /opt/agent/commands ]; then
    mkdir -p /home/node/.claude/commands
    cp /opt/agent/commands/*.md /home/node/.claude/commands/ 2>/dev/null || true
    sudo chown -R node:node /home/node/.claude/commands 2>/dev/null || true
    _CMD_COUNT=$(ls /home/node/.claude/commands/*.md 2>/dev/null | wc -l)
    echo "[Agent] Installed $_CMD_COUNT slash command(s)"
fi

# ── MCP config injection ──────────────────────────────────────
if [ -n "$MCP_CONFIG" ]; then
    echo "[Agent] Installing MCP config..."
    mkdir -p /home/node/.claude
    if [ -f /home/node/.claude/settings.json ]; then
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
    sudo chown -R node:node /home/node/.claude
    echo "[Agent] MCP config installed"
fi

# ── Launch A2A server with auto-restart ───────────────────────
# This script runs as ROOT (Dockerfile USER root).
# The while-loop is a root process — node user cannot kill it.
# uvicorn runs as node (via su) so file operations use correct
# ownership. If agent's pkill kills uvicorn, the root loop
# restarts it in 2 seconds. Combined with high port (48001+),
# the A2A server is effectively unkillable by agent code.
echo "[Agent] Starting A2A server on port ${A2A_PORT:-48001} (root loop + node uvicorn)..."

LOG_DIR="/logs"
LOG_FILE=""
if [ -d "$LOG_DIR" ]; then
    LOG_FILE="${LOG_DIR}/agent-${AGENT_ID:-${AGENT_ROLE:-unknown}}.log"
fi

# Use programmatic launcher (a2a_serve.py) instead of `python3 -m uvicorn`
# so that killall/pkill -f uvicorn does NOT match the A2A process.
# Process cmdline: "python3 /opt/agent/a2a_serve.py" — no "uvicorn" in it.
while true; do
    if [ -n "$LOG_FILE" ]; then
        python3 /opt/agent/a2a_serve.py 2>&1 | tee -a "$LOG_FILE"
    else
        python3 /opt/agent/a2a_serve.py
    fi
    EXIT_CODE=$?
    echo "[Agent] A2A server exited (rc=$EXIT_CODE), restarting in 2s..."
    sleep 2
done
