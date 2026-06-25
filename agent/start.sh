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

# ── Persona subagent (P-G aspect 装配阶段 2) ──────────────────
# Write /home/node/.claude/agents/active-persona.md so the per-task
# `claude --agent active-persona` invocation in claude_runner.py picks
# up the user-chosen persona. Skipped when AGENT_PERSONA_ID /
# AGENT_PERSONA_BODY env are unset (legacy rounds whose
# TeamMember.persona is empty) — claude then uses its default
# system prompt.
#
# Body is piped via printf %s from the env var (no shell expansion of
# $-references / backticks / backslashes inside the persona text) so
# persona bodies containing code samples or template tokens round-trip
# verbatim from DB → env → file.
if [ -n "${AGENT_PERSONA_ID:-}" ] && [ -n "${AGENT_PERSONA_BODY:-}" ]; then
    sudo mkdir -p /home/node/.claude/agents
    _PERSONA_FILE=/home/node/.claude/agents/active-persona.md
    {
        printf -- '---\ndescription: %s\n---\n' "$AGENT_PERSONA_ID"
        printf -- '%s\n' "$AGENT_PERSONA_BODY"
    } | sudo tee "$_PERSONA_FILE" >/dev/null
    sudo chown -R node:node /home/node/.claude
    echo "[Agent] active persona: ${AGENT_PERSONA_ID}"
fi

# ── Pre-install supervisor so first svc-start is instant ──────
# 镜像里没预装 supervisor(requirements.txt 没列),bashrc-extra
# _svc_ensure_supervisord 的兜底 pip 又因 PEP 668(Python 3.11+)
# 被静默拒绝(老版本 pip install 没加 --break-system-packages,且把
# stderr 吞了)。结果每个 round 第一次 svc-start 立刻报错,agent
# 看不到根因花 30+ turn 在 supervisorctl 上瞎试。这里启动期一次
# 性装好,bashrc-extra 进 svc-start 时 `command -v supervisord`
# 直接 true,完全跳过 lazy install。
if ! command -v supervisord >/dev/null 2>&1 \
        && ! [ -x /home/node/.local/bin/supervisord ]; then
    echo "[Agent] Pre-installing supervisor (one-time, eliminates first-svc-start PEP668 stall)..."
    if pip3 install --break-system-packages --user --quiet \
            -i https://mirrors.aliyun.com/pypi/simple/ \
            supervisor 2>&1 | tail -3; then
        echo "[Agent] supervisor pre-install ok"
    else
        echo "[Agent] WARN: supervisor pre-install failed; svc-start will retry lazily"
    fi
fi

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
# P-G.5 hotfix: never let a malformed MCP_CONFIG kill start.sh.
# Previously this block ran under ``set -e`` with a Python heredoc that
# raised ValueError on bad JSON — bailing start.sh before uvicorn ever
# launched, leaving /health unreachable for the rest of the round.
# Now the whole block is opt-in via the success of each step, logs the
# failure, and never propagates a non-zero exit.
if [ -n "$MCP_CONFIG" ]; then
    echo "[Agent] Installing MCP config..."
    mkdir -p /home/node/.claude || true
    if ! python3 - <<'PYEOF'
import json
import logging
import os
import sys

logging.basicConfig(level=logging.INFO, format="[Agent][mcp-config] %(message)s")
log = logging.getLogger("mcp-config")

raw = os.environ.get("MCP_CONFIG", "").strip()
if not raw:
    log.info("MCP_CONFIG empty, nothing to install")
    sys.exit(0)

try:
    override = json.loads(raw)
except (json.JSONDecodeError, TypeError, ValueError) as exc:
    log.warning("MCP_CONFIG is not valid JSON (%s); skipping", exc)
    sys.exit(0)

if not isinstance(override, dict):
    log.warning("MCP_CONFIG is not a JSON object; skipping")
    sys.exit(0)

settings_path = "/home/node/.claude/settings.json"
existing = {}
if os.path.isfile(settings_path):
    try:
        with open(settings_path, encoding="utf-8") as fh:
            existing = json.load(fh)
        if not isinstance(existing, dict):
            log.warning("existing settings.json is not an object; resetting")
            existing = {}
    except (json.JSONDecodeError, OSError, ValueError) as exc:
        log.warning("could not read existing settings.json (%s); resetting", exc)
        existing = {}

existing.update(override)
try:
    with open(settings_path, "w", encoding="utf-8") as fh:
        json.dump(existing, fh, indent=2)
    log.info("wrote %d top-level keys to %s", len(existing), settings_path)
except OSError as exc:
    log.warning("could not write settings.json (%s); continuing", exc)
PYEOF
    then
        echo "[Agent] WARNING: MCP config installer exited non-zero; continuing without MCP"
    fi
    sudo chown -R node:node /home/node/.claude 2>/dev/null || true
    echo "[Agent] MCP config step done"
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
