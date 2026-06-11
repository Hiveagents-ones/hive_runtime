#!/bin/bash
# verify-gate (formerly contract-check-gate) — PreToolUse Bash hook.
#
# Frontend agents only.  Intercepts `git commit` / `git push` and runs
# two checks in sequence; ANY check failing rejects the Bash call
# (exit 2) and reflects the report to the LLM via stderr.
#
# Checks (in order, fail-fast):
#   1. contract-check: fetch / mock vs api_spec.json (v130)
#   2. runtime-smoke:  frontend dev/preview server actually serves a
#                      non-blank, mountable SPA shell (v132)
#
# v129/v130 evidence:
#   - prompt-only "you must run /contract-check" got 0 invocations
#   - v130 R2 491: agent emitted fix-verify-deliver=success while page
#     was a complete white screen (AuthContext loop), acceptance
#     scored 0.15.  v132 adds runtime smoke so a white-screen commit
#     is rejected before push.
#
# Silent skip when:
#   - HIVECORE_PEER_PUSH=0
#   - AGENT_ROLE does not contain "frontend"
#   - command is not git commit / git push
#   - api_spec.json is missing (only contract-check skips; smoke still
#     runs because service health is independent of spec)
set +e

[ "${HIVECORE_PEER_PUSH:-1}" = "0" ] && exit 0

INPUT=$(cat 2>/dev/null) || exit 0

# Gate: only frontend role
case "${AGENT_ROLE,,}" in
    *frontend*) ;;
    *) exit 0 ;;
esac

# Parse tool_name + command from JSON stdin via python (no jq).
TOOL_NAME=$(CC_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('CC_INPUT', ''))
    sys.stdout.write(str(d.get('tool_name', '')))
except Exception:
    pass
" 2>/dev/null) || exit 0

case "$TOOL_NAME" in
    Bash|bash|BashTool|bash_tool) ;;
    *) exit 0 ;;
esac

COMMAND=$(CC_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('CC_INPUT', ''))
    ti = d.get('tool_input', {}) or {}
    sys.stdout.write(str(ti.get('command', '') if isinstance(ti, dict) else ''))
except Exception:
    pass
" 2>/dev/null) || exit 0

[ -z "$COMMAND" ] && exit 0

# Match `git commit` / `git push` (allow leading whitespace, env vars,
# subshell, semicolon chains).  We don't gate `git add` — only the
# moments that publish work.
if ! printf '%s' "$COMMAND" | grep -qE '(^|[[:space:];&|()$])git[[:space:]]+(commit|push)([[:space:]]|$)'; then
    exit 0
fi

# ── Check 1: contract-check ─────────────────────────────────────
# Skip silently if api_spec.json is missing (backend hasn't published).
SPEC="${PEER_COMM_CONTRACTS_DIR:-/workspace/shared/contracts}/api_spec.json"
CC_SCRIPT="/opt/agent/skills/contract-check/contract-check.py"
if [ -f "$SPEC" ] && { [ -x "$CC_SCRIPT" ] || [ -r "$CC_SCRIPT" ]; }; then
    CC_OUT=$(python3 "$CC_SCRIPT" 2>&1)
    CC_RC=$?
    if [ "$CC_RC" != "0" ]; then
        {
            printf '%s\n' "$CC_OUT"
            printf '\n'
            printf '[verify-gate] git commit/push blocked: contract-check found mismatches above.\n'
            printf '[verify-gate] Fix every item, then retry the commit.\n'
        } 1>&2
        exit 2
    fi
fi

# ── Check 2: runtime-smoke ──────────────────────────────────────
# Verify the dev/preview server actually serves a mountable SPA shell.
# Catches the v130 R2 white-screen failure mode (Agent self-reports
# success while service is broken).
SMOKE_SCRIPT="/opt/agent/skills/runtime-smoke/runtime-smoke.py"
if [ -x "$SMOKE_SCRIPT" ] || [ -r "$SMOKE_SCRIPT" ]; then
    SMOKE_OUT=$(python3 "$SMOKE_SCRIPT" 2>&1)
    SMOKE_RC=$?
    if [ "$SMOKE_RC" != "0" ]; then
        {
            printf '%s\n' "$SMOKE_OUT"
            printf '\n'
            printf '[verify-gate] git commit/push blocked: runtime-smoke detected service unhealthy or page is white screen.\n'
            printf '[verify-gate] Fix the service / start it, verify with curl + Playwright, then retry the commit.\n'
            printf '[verify-gate] To bypass once (DO NOT use unless approved): set HIVECORE_PEER_PUSH=0 in this shell.\n'
        } 1>&2
        exit 2
    fi
fi

# Both checks passed → let git proceed.
exit 0
