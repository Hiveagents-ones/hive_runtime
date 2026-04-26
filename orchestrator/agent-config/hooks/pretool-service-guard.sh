#!/bin/bash
# v106 T1a — PreToolUse guard for Bash + Write/Edit.
#
# Bash branch: reject naked long-running service start commands;
# force `svc-start`.  Matched: nohup ... vite/next/uvicorn/gunicorn/
# node server/tsx / mvn spring-boot:run / manage.py runserver /
# rails server / npm|pnpm|yarn run dev|start / npx vite.
# Bypass when command contains `svc-start `.
#
# Write/Edit branch (v119.12 T2): block non-owners from fabricating
# API contracts.  Rules:
#   A) writes under shared/contracts/ only by 后端 / backend role
#   B) writes with contract-shape names (apiVersionConfig,
#      endpointOverrides, apiContract, apiSpec, schemaSpec, etc.)
#      in own repo are blocked for non-backend roles — contract
#      shape must live in shared/contracts/api_spec.json.
# Motivation: round 162 Agent-0 (前端) wrote apiVersionConfig.ts
# with fabricated supportedVersions + endpointOverrides while the
# real contract was not yet written by Agent-1 (后端, stuck in
# port_3001 loop).  Frontend should ask_peer + wait, not
# self-author.
#
# Exit 2 = block with reason shown to the agent (Claude Code
# PreToolUse contract).  Exit 0 = allow.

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
    Write|write|Edit|edit|MultiEdit|multiedit)
        # v119.12 T2 — contract fabrication guard.
        FILE_PATH=$(echo "$INPUT" | python3 -c "
import sys, json
try:
    d = json.load(sys.stdin)
    print(d.get('tool_input', {}).get('file_path', ''))
except Exception:
    print('')
" 2>/dev/null)
        ROLE="${AGENT_ROLE:-unknown}"
        IS_BACKEND=0
        if [[ "$ROLE" =~ 后端 ]] || [[ "$ROLE" =~ [Bb]ackend ]]; then
            IS_BACKEND=1
        fi

        # Rule A: shared/contracts/* owner-only.
        if [[ "$FILE_PATH" == *"/shared/contracts/"* ]] && [ "$IS_BACKEND" = "0" ]; then
            cat >&2 <<RULEA_EOF
[contract-guard] BLOCKED: role="$ROLE" cannot write to shared/contracts/
(owner: 后端 / backend).  shared/contracts/ is the single source of
truth for API contracts.  Non-owners must request changes via peer-comm.

Correct action:
  ask_peer("<backend_agent_id>", "请在 shared/contracts/api_spec.json
  声明 <path> <method> 带 request/response schema")
  然后等 shared/contracts/api_spec.json 更新后再继续。

File attempted: $FILE_PATH
RULEA_EOF
            exit 2
        fi

        # Rule B: contract-shape filenames in own repo.
        NAME=$(basename "$FILE_PATH")
        if [[ "$NAME" =~ ^(apiVersionConfig|apiVersion|endpointOverride|endpointOverrides|endpointMap|apiContract|apiSpec|schemaSpec|contractSpec|apiSchema|apiEndpoints)\.(ts|tsx|js|jsx|json|yaml|yml)$ ]] && [ "$IS_BACKEND" = "0" ]; then
            cat >&2 <<RULEB_EOF
[contract-guard] BLOCKED: fabricating an API contract in own repo.
File "$NAME" names a contract artifact (version list / endpoint
overrides / schema spec) that must be defined once in
shared/contracts/api_spec.json by the backend owner.

role="$ROLE",  file="$FILE_PATH"

Correct action:
  ask_peer("<backend_agent_id>", "我需要 XXX 接口/版本信息,请写到
  shared/contracts/api_spec.json")
  然后 Read shared/contracts/api_spec.json 拿契约。

Bypass by renaming (if truly consumer-side):
  - apiClient.ts / apiTypes.ts      — consumer client / type aliases
  - <feature>Service.ts             — per-feature service wrapper
  - codegen/*.ts                    — generated from shared/contracts/*
RULEB_EOF
            exit 2
        fi
        exit 0
        ;;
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
