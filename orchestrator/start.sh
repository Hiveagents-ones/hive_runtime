#!/bin/bash
set -e
echo "[Orchestrator] ========================================="
echo "[Orchestrator] HiveCore Container Orchestrator starting"
echo "[Orchestrator] Execution: ${EXECUTION_ROUND_ID:-unknown}"
echo "[Orchestrator] ========================================="
sudo mkdir -p /workspace/repo /home/node/.claude /home/node/.cache/ms-playwright /tmp/playwright-userdata
sudo chown -R node:node /workspace /home/node/.claude /home/node/.cache /tmp/playwright-userdata
# Playwright MCP expects "chrome" at /opt/google/chrome/chrome — symlink to pre-installed chromium
# Dynamically find the chromium binary (path varies by image version)
CHROME_BIN=$(find /opt/playwright-browsers -name "chrome" -path "*/chromium*/chrome" -type f 2>/dev/null | head -1)
if [ -z "$CHROME_BIN" ]; then
    CHROME_BIN=$(find /opt/playwright-browsers -name "chrome" -type f 2>/dev/null | head -1)
fi
if [ -n "$CHROME_BIN" ]; then
    sudo mkdir -p /opt/google/chrome
    sudo ln -sf "$CHROME_BIN" /opt/google/chrome/chrome
    echo "[Orchestrator] Chrome symlink: /opt/google/chrome/chrome -> $CHROME_BIN"
else
    echo "[Orchestrator] WARNING: No chromium binary found in /opt/playwright-browsers/"
fi
git config --global user.email "agent@hivecore.local"
git config --global user.name "HiveCore Agent"
git config --global init.defaultBranch main
# ── Install agent config from bundle files ──────────────────
# All hot-updatable config lives in /opt/orchestrator/agent-config/
# so code bundles can ship CLAUDE.md, hooks, .bashrc changes.
_AGENT_CFG="/opt/orchestrator/agent-config"
if [ -f "$_AGENT_CFG/CLAUDE.md" ]; then
    mkdir -p /home/node/.claude
    cp "$_AGENT_CFG/CLAUDE.md" /home/node/.claude/CLAUDE.md
    echo "[Orchestrator] CLAUDE.md installed from bundle"
else
    echo "[Orchestrator] WARNING: $_AGENT_CFG/CLAUDE.md not found"
fi
if [ -f "$_AGENT_CFG/bashrc-extra.sh" ]; then
    cat "$_AGENT_CFG/bashrc-extra.sh" >> /home/node/.bashrc
    echo "[Orchestrator] .bashrc extras installed from bundle"
fi
if [ -d "$_AGENT_CFG/hooks" ]; then
    mkdir -p /home/node/.claude/hooks
    cp "$_AGENT_CFG/hooks/"* /home/node/.claude/hooks/
    chmod +x /home/node/.claude/hooks/*.sh 2>/dev/null
    echo "[Orchestrator] Hooks installed from bundle"
fi
# Build settings.json with language + MCP config + hooks
python3 -c "
import json, os, sys
settings = {'language': '中文'}
mcp_raw = os.environ.get('MCP_CONFIG', '')
if mcp_raw:
    try:
        mcp = json.loads(mcp_raw)
        settings.update(mcp)
    except Exception:
        pass

# Hook registration: deterministic filename-to-event mapping.
# Adding a new hook = add a row here AND drop the .sh into agent-config/hooks/.
# (Earlier code used hook_files[0], which silently picked one .sh and ignored
# the rest -- that was a bug; this table fixes it.)
hooks_dir = '/home/node/.claude/hooks'
HOOK_BINDINGS = [
    # (filename, event, matcher, timeout_seconds)
    ('log-mcp-result.sh',       'PostToolUse', 'mcp__.*', 5),
    ('pretool-service-guard.sh','PreToolUse',  '',        10),
    ('report-skill-usage.sh',   'Stop',        '',        15),
]
hooks_block = {}
if os.path.isdir(hooks_dir):
    present = set(os.listdir(hooks_dir))
    for fname, event, matcher, timeout in HOOK_BINDINGS:
        if fname not in present:
            continue
        hooks_block.setdefault(event, []).append({
            'matcher': matcher,
            'hooks': [{
                'type': 'command',
                'command': os.path.join(hooks_dir, fname),
                'timeout': timeout,
            }],
        })
    # Warn about any .sh that isn't in the binding table
    unknown = [
        f for f in sorted(present)
        if f.endswith('.sh') and f not in {b[0] for b in HOOK_BINDINGS}
    ]
    for f in unknown:
        print(
            '[Orchestrator] WARN: hook file ' + f + ' has no event binding; skipping',
            file=sys.stderr,
        )

if hooks_block:
    settings['hooks'] = hooks_block

with open('/home/node/.claude/settings.json', 'w') as f:
    json.dump(settings, f, ensure_ascii=False, indent=2)
"
echo "[Orchestrator] Settings installed"
# Install Claude Code skills (docx, pdf, pptx, xlsx, web-access)
if [ -d /opt/skills ]; then
    mkdir -p /home/node/.claude/skills
    cp -r /opt/skills/* /home/node/.claude/skills/
    echo "[Orchestrator] Skills installed: $(ls /home/node/.claude/skills | tr '\n' ' ')"
fi
if [ -n "$CODE_BUNDLE_URL" ]; then
    echo "[Orchestrator] Hot-code update: $CODE_BUNDLE_URL"
    BUNDLE_TMP="/tmp/_code_bundle.tar.gz"
    if curl -sfL -o "$BUNDLE_TMP" "$CODE_BUNDLE_URL"; then
        sudo tar xzf "$BUNDLE_TMP" -C /opt
        sudo chmod -R a+rX /opt/orchestrator /opt/packages 2>/dev/null || true
        rm -f "$BUNDLE_TMP"
        echo "[Orchestrator] Code bundle applied"
        python3 -c "import orchestration; print('Module OK:', orchestration.__file__)" 2>&1 || true
        # Re-install agent config from updated bundle
        if [ -f "$_AGENT_CFG/CLAUDE.md" ]; then
            cp "$_AGENT_CFG/CLAUDE.md" /home/node/.claude/CLAUDE.md
            echo "[Orchestrator] CLAUDE.md re-applied from bundle"
        fi
        if [ -f "$_AGENT_CFG/bashrc-extra.sh" ]; then
            cat "$_AGENT_CFG/bashrc-extra.sh" >> /home/node/.bashrc
        fi
        if [ -d "$_AGENT_CFG/hooks" ]; then
            cp "$_AGENT_CFG/hooks/"* /home/node/.claude/hooks/ 2>/dev/null
            chmod +x /home/node/.claude/hooks/*.sh 2>/dev/null
        fi
    else
        echo "[Orchestrator] WARNING: code bundle download failed"
    fi
fi
echo "[Orchestrator] Launching orchestrator..."
exec python3 -m orchestration.container_orchestrator
