#!/bin/bash
# v106 T1a — PreToolUse guard for Bash.
# Reject naked long-running service start commands; force `svc-start`.
#
# Matched patterns (any of):
#   nohup ... vite / next / uvicorn / gunicorn / node server / tsx /
#   mvn spring-boot:run / python manage.py runserver / rails server /
#   npm run dev / npm run start / pnpm dev / yarn dev
#
# Bypass when command already contains `svc-start ` (supervisord-backed).
#
# Exit 2 = block with reason shown to the agent (Claude Code PreToolUse
# contract).  Exit 0 = allow.

INPUT=$(cat)

TOOL=$(echo "$INPUT" | python3 -c "
import sys, json
try:
    d = json.load(sys.stdin)
    print(d.get('tool_name', ''))
except Exception:
    print('')
" 2>/dev/null)

# v106.3 — unconditional diagnostic so we can tell from agent logs
# whether the hook fired at all.  This line goes to every invocation
# regardless of tool type and exit decision.
echo "[service-guard] fired tool=${TOOL:-<none>}" >&2

case "$TOOL" in
    Bash|bash|BashTool|bash_tool) ;;
    *) exit 0 ;;
esac

CMD=$(echo "$INPUT" | python3 -c "
import sys, json
try:
    d = json.load(sys.stdin)
    print(d.get('tool_input', {}).get('command', ''))
except Exception:
    print('')
" 2>/dev/null)

# Already using svc-start — allow.
if echo "$CMD" | grep -qE '(^|[[:space:]&|;])svc-start[[:space:]]'; then
    exit 0
fi

# Compile long-running service pattern list.
BLOCKED_RE='(nohup[[:space:]]+.*(vite|next|uvicorn|gunicorn|node[[:space:]]+.*server|tsx[[:space:]]+)|[[:space:]]mvn[[:space:]]+.*spring-boot:run|python[[:space:]]+.*manage\.py[[:space:]]+runserver|[[:space:]]rails[[:space:]]+server|npm[[:space:]]+run[[:space:]]+(dev|start)([[:space:]]|$)|pnpm[[:space:]]+(run[[:space:]]+)?dev([[:space:]]|$)|yarn[[:space:]]+(run[[:space:]]+)?dev([[:space:]]|$)|npx[[:space:]]+vite([[:space:]]|$))'

if echo " $CMD" | grep -qE "$BLOCKED_RE"; then
    cat >&2 <<EOF
[service-guard] BLOCKED: this command starts a long-running service
outside svc-start.  Long-running services MUST be registered with
svc-start (supervisord) so:
  - they auto-restart on crash
  - their port matches services.json (hard contract, not Vite default
    fallback to 5186)
  - their logs are discoverable via svc-logs <name>

Rewrite as:
  svc-start <name> \$MY_SERVICE_PORT <cwd> <command... --port \$MY_SERVICE_PORT>

For Vite you MUST also set \`strictPort: true\` in vite.config.js so
port-drift fails loudly instead of silently picking 5186.

Blocked command: ${CMD:0:400}
EOF
    exit 2
fi

exit 0
