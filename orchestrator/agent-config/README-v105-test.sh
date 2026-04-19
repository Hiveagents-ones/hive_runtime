#!/bin/bash
# v105 T1 smoke: svc-start must REJECT commands without --port
# and ACCEPT commands with --port / $MY_SERVICE_PORT.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Mock supervisord so svc-start does not fail at write time
_svc_ensure_supervisord() { return 0; }
supervisorctl() { echo "mock: $*"; }
export -f _svc_ensure_supervisord supervisorctl

source "$SCRIPT_DIR/bashrc-extra.sh"

# Case 1: no port reference → FAIL (exit 1)
set +e
output=$(svc-start fail-no-port 1234 /tmp 'node server.js' 2>&1)
rc=$?
set -e
if [ "$rc" -eq 0 ]; then
    echo "FAIL: svc-start with bare 'node server.js' should have rejected (rc=$rc)"
    echo "$output"
    exit 2
fi
if ! echo "$output" | grep -qE "\[svc\] (FAIL|ERROR|REJECT)"; then
    echo "FAIL: expected FAIL/ERROR/REJECT message, got: $output"
    exit 2
fi

# Case 2: --port $MY_SERVICE_PORT → OK (rc=0, no FAIL message)
set +e
output=$(svc-start ok-explicit 1234 /tmp 'node server.js --port $MY_SERVICE_PORT' 2>&1)
rc=$?
set -e
if [ "$rc" -ne 0 ]; then
    echo "FAIL: svc-start with explicit --port should succeed (rc=$rc)"
    exit 2
fi

# Case 3: -p 3000 → OK
set +e
output=$(svc-start ok-dashp 3000 /tmp 'python -m app -p 3000' 2>&1)
rc=$?
set -e
if [ "$rc" -ne 0 ]; then
    echo "FAIL: svc-start with '-p 3000' should succeed (rc=$rc)"
    exit 2
fi

echo "ALL PASS"
