#!/bin/bash
# SessionStart hook: role-aware preamble — backend sees "you claimed",
# others see "backend is working on (you may mock)".
#
# Always exit 0; never break Claude Code startup.
set +e
[ "${HIVECORE_PEER_PUSH:-1}" = "0" ] && exit 0

# Append stderr to an in-container log for debugging (not sent to LLM)
exec 2>>/tmp/peer-comm-hook.log

# ── Ensure superpowers plugin installed at claude-plugins-official cache path
# (idempotent; this hook fires every Claude Code session start). Bundle ships
# superpowers/5.0.7 under /opt/agent/skills/superpowers/. Claude CLI auto-
# discovers plugins under ~/.claude/plugins/cache/<marketplace>/<plugin>/<ver>/
# so we mirror that layout. Done in hook (not start.sh) per "extra over baked"
# principle: every config change should hot-update via bundle, no Dockerfile.
_SP_SRC=/opt/agent/skills/superpowers
_SP_DST=/home/node/.claude/plugins/cache/claude-plugins-official/superpowers/5.0.7
if [ -d "$_SP_SRC" ] && [ ! -f "$_SP_DST/.claude-plugin/plugin.json" ]; then
    mkdir -p "$(dirname "$_SP_DST")" 2>/dev/null
    cp -r "$_SP_SRC" "$_SP_DST" 2>/dev/null && \
        echo "[hook] superpowers plugin installed at $_SP_DST" >&2
fi

python3 - <<'PY' 2>/dev/null || true
import os, sys
sys.path.insert(0, "/opt/agent/hooks")
try:
    from _common import load_peers, load_spec
except Exception:
    sys.exit(0)

AGENT_ID = os.environ.get("AGENT_ID", "")
AGENT_ROLE = os.environ.get("AGENT_ROLE", "").lower()

peers = load_peers()
spec = load_spec()

lines: list[str] = ["## Team & contracts snapshot"]

# Teammates (exclude self)
other_peers = [(aid, info) for aid, info in peers.items() if aid != AGENT_ID]
if other_peers:
    lines.append("\n### Teammates")
    for aid, info in other_peers:
        role = info.get("role", aid)
        lines.append(f"- **{role}** (id: `{aid}`)")

# Claimed endpoints with role-aware framing
paths = spec.get("paths", {}) if isinstance(spec.get("paths"), dict) else {}
claimed = [(p, m) for p, m in paths.items()
           if isinstance(m, dict) and m.get("status") == "claimed"]

if claimed:
    is_backend = "backend" in AGENT_ROLE
    if is_backend:
        # Backend sees only endpoints it owns (or unowned) as its own claims
        own = [(p, m) for p, m in claimed
               if not m.get("owner") or m.get("owner") == AGENT_ID]
        if own:
            lines.append(
                "\n### Endpoints you claimed (complete then /verify "
                "auto-publishes)"
            )
            for p, m in own:
                method = m.get("method", "GET")
                desc = m.get("description", "")
                lines.append(f"- `{method} {p}` — {desc}")
    else:
        # Frontend / QA / design: show all claimed endpoints as "backend WIP"
        lines.append(
            "\n### Backend is implementing these — you may mock for now"
        )
        for p, m in claimed:
            method = m.get("method", "GET")
            desc = m.get("description", "")
            lines.append(f"- `{method} {p}` — {desc}")
        lines.append(
            "\nWhen backend finishes an endpoint you will receive a "
            "`[Peer Mailbox]` event notification. Full schemas at "
            "`/workspace/shared/contracts/api_spec.json`."
        )

# Only print if we have content beyond the header
if len(lines) > 1:
    print("\n".join(lines))
PY

exit 0
