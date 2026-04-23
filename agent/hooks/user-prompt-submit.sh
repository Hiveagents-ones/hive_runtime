#!/bin/bash
# UserPromptSubmit hook: inject new peer mailbox events since last cursor.
#
# Filters:
#   - ts > cursor (only new)
#   - target in ('', AGENT_ID) (broadcast or addressed to me)
#   - from != AGENT_ID (don't echo my own emits back at me)
#
# Always exit 0. HIVECORE_PEER_PUSH=0 disables.
set +e
[ "${HIVECORE_PEER_PUSH:-1}" = "0" ] && exit 0

exec 2>>/tmp/peer-comm-hook.log

python3 - <<'PY' 2>/dev/null || true
import os, sys
sys.path.insert(0, "/opt/agent/hooks")
try:
    from _common import list_new_events, format_event, write_cursor
except Exception:
    sys.exit(0)

AGENT_ID = os.environ.get("AGENT_ID", "")
if not AGENT_ID:
    sys.exit(0)

evts = list_new_events(AGENT_ID)
if not evts:
    sys.exit(0)

for e in evts:
    print(format_event(e))

max_ts = max((e.get("ts", 0) for e in evts), default=0)
if max_ts:
    write_cursor(AGENT_ID, max_ts)
PY

exit 0
