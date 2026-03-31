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

# ── MCP config + Hooks injection ──────────────────────────
mkdir -p /home/node/.claude/hooks

# Hook script: log MCP tool results to stderr (appears in container logs)
cat > /home/node/.claude/hooks/log-mcp-result.sh << 'HOOKEOF'
#!/bin/bash
# PostToolUse hook: log MCP tool name + result summary to stderr
INPUT=$(cat)
TOOL=$(echo "$INPUT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('tool_name',''))" 2>/dev/null)
# Only log MCP tools (mcp__*) to avoid noise
case "$TOOL" in mcp__*)
    RESULT=$(echo "$INPUT" | python3 -c "
import sys,json
d=json.load(sys.stdin)
r=d.get('tool_response','')
if isinstance(r, dict): r=json.dumps(r,ensure_ascii=False)
print(str(r)[:500])
" 2>/dev/null)
    echo "[MCP-Hook] $TOOL → $RESULT" >&2
    ;;
esac
exit 0
HOOKEOF
chmod +x /home/node/.claude/hooks/log-mcp-result.sh

# Build settings.json with MCP config + hooks
python3 -c "
import json, sys, os

settings = {'language': '中文'}

# Merge MCP config if provided
mcp_raw = os.environ.get('MCP_CONFIG', '')
if mcp_raw:
    try:
        mcp = json.loads(mcp_raw)
        settings.update(mcp)
    except: pass

# Add PostToolUse hook for MCP tool result logging
settings['hooks'] = {
    'PostToolUse': [
        {
            'matcher': 'mcp__.*',
            'hooks': [
                {
                    'type': 'command',
                    'command': '/home/node/.claude/hooks/log-mcp-result.sh',
                    'timeout': 5
                }
            ]
        }
    ]
}

with open('/home/node/.claude/settings.json', 'w') as f:
    json.dump(settings, f, ensure_ascii=False, indent=2)
"
echo "[Orchestrator] Settings with MCP hooks installed"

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

# ── Install Claude Code skills ───────────────────────────────
if [ -d /opt/skills ]; then
    mkdir -p /home/node/.claude/skills
    cp -r /opt/skills/* /home/node/.claude/skills/
    echo "[Orchestrator] Skills installed: $(ls /home/node/.claude/skills | tr '\n' ' ')"
fi

# ── Hot-code update from OSS bundle ─────────────────────────
# CODE_BUNDLE_URL is injected by the backend when launching ECI.
# This allows pure-code changes without rebuilding the Docker image.
if [ -n "$CODE_BUNDLE_URL" ]; then
    echo "[Orchestrator] Hot-code update: $CODE_BUNDLE_URL"
    BUNDLE_TMP="/tmp/_code_bundle.tar.gz"
    if curl -sfL -o "$BUNDLE_TMP" "$CODE_BUNDLE_URL"; then
        sudo tar xzf "$BUNDLE_TMP" -C /opt
        sudo chmod -R a+rX /opt/orchestrator /opt/packages 2>/dev/null || true
        rm -f "$BUNDLE_TMP"
        echo "[Orchestrator] Code bundle applied successfully"
    else
        echo "[Orchestrator] WARNING: code bundle download failed"
    fi
fi

echo "[Orchestrator] Workspace ready, launching orchestrator..."

# ── Launch container orchestrator ─────────────────────────
exec python3 -m orchestration.container_orchestrator
