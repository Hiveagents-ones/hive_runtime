#!/bin/bash
# shared-readonly-guard — PreToolUse hook (Edit|Write matcher).
#
# Rejects any Edit/Write targeting /workspace/shared/* unless the agent's
# AGENT_ROLE is code-backend. Backend owns the shared/ namespace
# (api_spec.json, services.json, etc.). Other roles must negotiate via
# ask_peer instead of editing the files themselves.
#
# Input: JSON on stdin with shape {"tool_name": "...", "tool_input": {...}}.
# Exit 2 with stderr message surfaces the rejection to Claude Code, which
# relays it to the LLM so it can choose a different path.
#
# All failure modes degrade to exit 0 (silent skip) per peer-comm design.
set -u

INPUT=$(cat 2>/dev/null) || exit 0

FILE_PATH=$(printf '%s' "$INPUT" | python3 -c "
import json, sys
try:
    data = json.load(sys.stdin)
    print(data.get('tool_input', {}).get('file_path', ''))
except Exception:
    pass
" 2>/dev/null) || exit 0

[ -z "$FILE_PATH" ] && exit 0

case "$FILE_PATH" in
    /workspace/shared/*|/shared/*)
        ;;
    *)
        exit 0
        ;;
esac

ROLE="${AGENT_ROLE:-unknown}"
if [ "$ROLE" = "code-backend" ]; then
    exit 0
fi

cat >&2 <<EOF
/workspace/shared/ is read-only for your role (AGENT_ROLE=$ROLE).
Only code-backend owns shared/ (api_spec.json, services.json, etc.).

If you need an API contract change (new endpoint, schema update, owner
reassignment), negotiate via peer-comm instead of editing the file:

  mcp__peer-comm__ask_peer(
    peer="<backend agent_id>",
    question="I need <METHOD> <path> with <schema>. Please add to api_spec.json and publish."
  )

Blocked target: $FILE_PATH
EOF
exit 2
