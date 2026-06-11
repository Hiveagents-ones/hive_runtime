#!/bin/bash
# Claude Code Stop hook — parses the just-finished session transcript and
# POSTs per-skill invocation counts back to backend.
#
# Hook protocol: stdin receives JSON {session_id, transcript_path,
# stop_hook_active}. The hook MUST exit 0 (never abort Stop) and SHOULD
# write only to stderr (never stdout — Claude Code may interpret stdout).
#
# Authentication and skill list come from
# /home/node/.claude/skill_invocation_meta.json which the orchestrator
# writes once per round (see backend
# orchestration/composer/skill_invocation_meta.py).
#
# Per-skill counts come from grepping the assistant content for skill
# name occurrences (see _report_skill_usage.py).

set +e  # never propagate failures

INPUT=$(cat)

# Extract transcript path from hook stdin
TRANSCRIPT_PATH=$(echo "$INPUT" | python3 -c "
import sys, json
try:
    d = json.load(sys.stdin)
    print(d.get('transcript_path', ''))
except Exception:
    print('')
" 2>/dev/null)

if [ -z "$TRANSCRIPT_PATH" ] || [ ! -f "$TRANSCRIPT_PATH" ]; then
    exit 0
fi

# Read meta file
META_PATH="${HOME:-/home/node}/.claude/skill_invocation_meta.json"
if [ ! -f "$META_PATH" ]; then
    exit 0
fi

# Extract fields + count invocations in one Python step (avoids parsing
# JSON twice in bash). Output is the request body or empty string.
BODY=$(META_PATH="$META_PATH" TRANSCRIPT="$TRANSCRIPT_PATH" \
    HOOKS_DIR="$(dirname "$0")" \
    python3 -c "
import json, os, sys
sys.path.insert(0, os.environ['HOOKS_DIR'])
try:
    with open(os.environ['META_PATH'], encoding='utf-8') as fh:
        meta = json.load(fh)
    if not meta.get('skill_names'):
        sys.exit(0)
    from _report_skill_usage import count_skill_invocations
    counts = count_skill_invocations(
        transcript_path=os.environ['TRANSCRIPT'],
        skill_names=meta['skill_names'],
    )
    # Drop zeros to keep payload tight
    counts = {k: v for k, v in counts.items() if v > 0}
    if not counts:
        sys.exit(0)
    body = {
        'agent_id': meta['agent_id'],
        'round_seq': int(meta['round_seq']),
        'project_id': meta['project_id'],
        'skill_invocations': counts,
    }
    print(json.dumps(body))
except Exception as exc:
    sys.exit(0)
" 2>/dev/null)

if [ -z "$BODY" ]; then
    exit 0
fi

# Read token + url from meta (separate Python invocation, also tolerates failures)
TOKEN=$(python3 -c "import json; m=json.load(open('$META_PATH')); print(m['token'])" 2>/dev/null)
URL=$(python3 -c "import json; m=json.load(open('$META_PATH')); print(m['url'])" 2>/dev/null)

if [ -z "$TOKEN" ] || [ -z "$URL" ]; then
    exit 0
fi

# Best-effort POST; ignore network errors.
curl -fsS -X POST "$URL" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    --max-time 10 \
    --data "$BODY" >/dev/null 2>&1

# Always exit 0; never block Stop.
exit 0
