#!/bin/bash
# PostToolUse hook: after Edit/Write on api_spec.json, validate JSON.
# If malformed, write stderr for Claude Code to reflect to LLM so it self-fixes.
set +e
[ "${HIVECORE_PEER_PUSH:-1}" = "0" ] && exit 0

exec 2>>/tmp/peer-comm-hook.log

# Store stdin in temp file, then pass as argument to Python
tmpfile=$(mktemp)
trap "rm -f $tmpfile" EXIT
cat > "$tmpfile"

python3 - "$tmpfile" << 'PYTHON_CODE'
import json, sys

tmpfile = sys.argv[1]

try:
    with open(tmpfile) as f:
        hook_input_json = f.read()
except Exception:
    sys.exit(0)

if not hook_input_json:
    sys.exit(0)

try:
    hook_input = json.loads(hook_input_json)
except Exception:
    sys.exit(0)

# We only care about Edit/Write on api_spec.json
tool_name = hook_input.get("tool_name") or ""
if tool_name not in ("Edit", "Write"):
    sys.exit(0)

tool_input = hook_input.get("tool_input") or {}
file_path = tool_input.get("file_path") or ""
if "contracts/api_spec.json" not in file_path:
    sys.exit(0)

# Read the actual file after Edit has been applied
try:
    with open(file_path) as f:
        json.load(f)
except FileNotFoundError:
    sys.exit(0)
except json.JSONDecodeError as e:
    sys.stderr.write(
        f"[peer-comm] api_spec.json JSON format error after your Edit: {e}. "
        f"Please Read the file and fix the syntax (missing comma, "
        f"trailing comma, unclosed brace, wrong quotes, etc.) in your next turn.\n"
    )
    sys.exit(2)

sys.exit(0)
PYTHON_CODE

rc=$?
[ "$rc" = "2" ] && exit 2
exit 0
