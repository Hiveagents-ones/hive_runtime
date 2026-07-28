#!/bin/bash
# Print service-port environment assignments for one concrete agent identity.
set -u

_SERVICES_PATH="${1:-}"
_AGENT_ID="${2:-}"
_SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
_OWNERSHIP_HELPER="${SERVICE_OWNERSHIP_HELPER:-$_SCRIPT_DIR/service_ownership.py}"

if [ -z "$_SERVICES_PATH" ] || [ ! -f "$_SERVICES_PATH" ]; then
    exit 0
fi
if [ ! -f "$_OWNERSHIP_HELPER" ]; then
    echo "[service-env] ownership helper missing: $_OWNERSHIP_HELPER" >&2
    exit 2
fi

exec python3 "$_OWNERSHIP_HELPER" env "$_SERVICES_PATH" "$_AGENT_ID"
