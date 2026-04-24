#!/bin/bash
# shared-readonly-guard — PreToolUse hook (Edit|Write|Bash matcher).
#
# Rejects any write-intent operation targeting /workspace/shared/* (or its
# /shared/ bind-mount alias) unless the agent's AGENT_ROLE is code-backend.
# Backend owns the shared/ namespace (api_spec.json, services.json, etc.).
# Other roles must negotiate via ask_peer instead of editing the files
# themselves.
#
# Catches three tool shapes:
#   1. tool_name in {Edit, Write} → check tool_input.file_path
#   2. tool_name == Bash          → scan tool_input.command for write-intent
#                                    tokens targeting shared/ (mv/rm/cp/
#                                    redirect/sed -i/chmod/chown/chattr/
#                                    git add of shared/, etc.)
#   3. anything else              → skip (allow)
#
# Input: JSON on stdin with shape {"tool_name": "...", "tool_input": {...}}.
# Exit 2 with stderr message surfaces the rejection to Claude Code, which
# relays it to the LLM so it can choose a different path.
#
# All failure modes degrade to exit 0 (silent skip) per peer-comm design.
set -u

INPUT=$(cat 2>/dev/null) || exit 0

ROLE="${AGENT_ROLE:-unknown}"
if [ "$ROLE" = "code-backend" ]; then
    exit 0
fi

# ── Parse tool_name + relevant fields via env-passed input ─────────────
# Using env var (not heredoc) avoids the `python3 - <<EOF | pipe` trap
# where the heredoc steals python's stdin.
TOOL_NAME=$(SRG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('SRG_INPUT', ''))
    sys.stdout.write(str(d.get('tool_name', '')))
except Exception:
    pass
" 2>/dev/null) || exit 0

FILE_PATH=$(SRG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('SRG_INPUT', ''))
    ti = d.get('tool_input', {}) or {}
    sys.stdout.write(str(ti.get('file_path', '') if isinstance(ti, dict) else ''))
except Exception:
    pass
" 2>/dev/null) || exit 0

COMMAND=$(SRG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('SRG_INPUT', ''))
    ti = d.get('tool_input', {}) or {}
    sys.stdout.write(str(ti.get('command', '') if isinstance(ti, dict) else ''))
except Exception:
    pass
" 2>/dev/null) || exit 0

# ── Case 1: Edit / Write — reject if file_path under shared ────────────
case "$TOOL_NAME" in
    Edit|Write|NotebookEdit)
        case "$FILE_PATH" in
            /workspace/shared/*|/shared/*)
                REJECT_REASON="Edit/Write to $FILE_PATH"
                ;;
            *)
                exit 0
                ;;
        esac
        ;;

    # ── Case 2: Bash — scan command for write-intent against shared ────
    Bash)
        [ -z "$COMMAND" ] && exit 0

        # Fast-path: if the command doesn't mention shared/ at all, allow.
        if ! printf '%s' "$COMMAND" | grep -qE '(^|[^a-zA-Z0-9/_-])(/workspace/shared|/shared)([/ ]|$)'; then
            exit 0
        fi

        # Write-intent patterns. Conservative — if ANY match, reject.
        # Covers mutation commands + I/O redirection.
        if printf '%s' "$COMMAND" | grep -qE '\b(mv|rm|rmdir|cp|mkdir|touch|ln|chmod|chown|chattr|install|dd|truncate|patch|sed[[:space:]]+-i|git[[:space:]]+add)\b.*(/workspace/shared|/shared)'; then
            REJECT_REASON="Bash command: $(printf '%s' "$COMMAND" | head -c 200)"
        elif printf '%s' "$COMMAND" | grep -qE '(>|>>|\btee\b).*(/workspace/shared|/shared)'; then
            REJECT_REASON="Bash redirection writes to shared: $(printf '%s' "$COMMAND" | head -c 200)"
        else
            # Mentions shared but no write intent (cat / ls / grep / find / etc.) — allow.
            exit 0
        fi
        ;;

    *)
        exit 0
        ;;
esac

cat >&2 <<EOF
/workspace/shared/ is read-only for your role (AGENT_ROLE=$ROLE).
Only code-backend owns shared/ (api_spec.json, services.json, contracts/,
messages/, etc.). shared/ is orchestrator-managed cross-agent comms —
**not** a git repo, **not** part of your workspace.

If you need an API contract change (new endpoint, schema update, owner
reassignment) or a service port registration, negotiate via peer-comm
instead of touching the file:

  mcp__peer-comm__ask_peer(
    peer="<backend agent_id>",
    question="I need <METHOD> <path> with <schema>. Please add to api_spec.json and publish."
  )

Blocked: $REJECT_REASON
EOF
exit 2
