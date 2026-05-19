#!/usr/bin/env bash
# Smoke test for the persona-file-write block in deploy/agent/start.sh.
# Replicates the inline block here (the block itself is the unit under test)
# and verifies it produces a valid ~/.claude/agents/active-persona.md file
# with frontmatter description = AGENT_PERSONA_ID and body = AGENT_PERSONA_BODY.

set -euo pipefail

TMPHOME=$(mktemp -d)
trap 'rm -rf "$TMPHOME"' EXIT
export HOME="$TMPHOME"

AGENT_PERSONA_ID="evidence-driven"
AGENT_PERSONA_BODY=$'你是测试人格。\n一行两行三行。'
export AGENT_PERSONA_ID AGENT_PERSONA_BODY

# Inline reproduction of the start.sh block (kept in sync manually — the
# real test is staging E2E which uses the actual start.sh).
if [ -n "${AGENT_PERSONA_ID:-}" ] && [ -n "${AGENT_PERSONA_BODY:-}" ]; then
    mkdir -p "$HOME/.claude/agents"
    cat > "$HOME/.claude/agents/active-persona.md" <<EOF
---
description: ${AGENT_PERSONA_ID}
---
${AGENT_PERSONA_BODY}
EOF
fi

F="$HOME/.claude/agents/active-persona.md"
[ -f "$F" ] || { echo "FAIL: file not created: $F"; exit 1; }
grep -q '^description: evidence-driven' "$F" || { echo "FAIL: frontmatter description missing"; cat "$F"; exit 1; }
grep -q '你是测试人格' "$F" || { echo "FAIL: body line 1 missing"; cat "$F"; exit 1; }
grep -q '一行两行三行' "$F" || { echo "FAIL: body line 2 missing"; cat "$F"; exit 1; }
echo "PASS: persona file written correctly"
