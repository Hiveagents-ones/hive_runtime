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

# ── svc-* service management (bashrc function + PATH wrappers) ─
# Agent sidecar is an independent container — /home/node/.bashrc is
# NOT shared with the orchestrator (earlier comment claiming inheritance
# was wrong). We install bashrc-extra.sh into the sidecar's .bashrc
# (interactive shells) AND generate /usr/local/bin/svc-* wrappers that
# source the same file (Claude Code's Bash tool is `bash -c` non-
# interactive and does NOT read .bashrc, so function alone is unreachable).
# Both paths call the same supervisord-backed function — no shadow.
_EXTRA="/opt/orchestrator/agent-config/bashrc-extra.sh"
if [ -f "$_EXTRA" ]; then
    if ! grep -q "bashrc-extra.sh" /home/node/.bashrc 2>/dev/null; then
        echo "source $_EXTRA" | sudo tee -a /home/node/.bashrc >/dev/null
    fi
    # v132 — wrappers MUST inject /home/node/.local/bin into PATH.
    # supervisord/supervisorctl are pip-installed --user (lazy on
    # first svc-start call) into ~/.local/bin/, which is NOT on the
    # default PATH for non-login `bash -c` shells (Claude Code's
    # Bash tool).  Without this export, `command -v supervisord`
    # inside _svc_ensure_supervisord returns false even after
    # successful pip install, and every svc-start call ends with
    # "supervisorctl not found" — wasting agent turns on
    # infrastructure debugging instead of the actual task.
    for _fn in svc-start svc-stop svc-restart svc-status svc-logs; do
        sudo tee "/usr/local/bin/$_fn" >/dev/null <<BINEOF
#!/bin/bash
export PATH="\$PATH:/home/node/.local/bin"
source $_EXTRA
$_fn "\$@"
BINEOF
        sudo chmod +x "/usr/local/bin/$_fn"
    done
    echo "[Agent] svc-* installed (bashrc + /usr/local/bin wrappers w/ PATH)"
fi

# ── Install superpowers plugin ───────────────────────────────
# Bundle ships superpowers/5.0.7 under /opt/agent/skills/superpowers/.
# Copy to /home/node/.claude/plugins/superpowers/ so Claude Code's
# Skill tool finds it (subagent-driven-development, requesting-code-review,
# verification-before-completion, etc.).
# Local tests (claude 2.1.119 non-interactive) confirmed:
# - skill content loads via Skill tool
# - Agent tool dispatches subagents successfully
# - HARD-GATE (e.g. brainstorming "user must approve") is bypassed by
#   autonomous-instruction in system prompt; no hang in non-interactive.
if [ -d /opt/agent/skills/superpowers ]; then
    sudo mkdir -p /home/node/.claude/plugins/
    sudo cp -r /opt/agent/skills/superpowers /home/node/.claude/plugins/
    sudo chown -R node:node /home/node/.claude/plugins/
    echo "[Agent] superpowers plugin installed at /home/node/.claude/plugins/superpowers/"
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
