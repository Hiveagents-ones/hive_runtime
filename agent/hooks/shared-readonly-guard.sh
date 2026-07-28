#!/bin/bash
# shared-readonly-guard — PreToolUse hook (Edit|Write|Bash matcher).
#
# Rejects unauthorized writes targeting /workspace/shared/* (or its /shared/
# bind-mount alias).  Contract owners may update contract artifacts, while
# orchestrator topology is immutable and only a declared service runner may
# write its exact startup_<AGENT_ID>.json fragment.
#
# Catches three tool shapes:
#   1. tool_name in {Edit, Write} → check tool_input.file_path
#   2. tool_name == Bash          → scan tool_input.command for write-intent
#                                    tokens targeting shared/ (mv/rm/cp/
#                                    redirect/sed -i/chmod/chown/chattr/
#                                    git add of shared/, etc.)
#   3. anything else              → skip (allow)
#
# Input: JSON on stdin with shape {"tool_name": "...", "tool_input": {...}}.
# Exit 2 with stderr message surfaces the rejection to Claude Code, which
# relays it to the LLM so it can choose a different path.
#
# All failure modes degrade to exit 0 (silent skip) per peer-comm design.
set -u

INPUT=$(cat 2>/dev/null) || exit 0

ROLE="${AGENT_ROLE:-unknown}"
AGENT_ID="${AGENT_ID:-}"
# Contract-owner roles (language-agnostic): any role name containing
# backend/api/platform/server/infra OR the Chinese "后端".
ROLE_LC=$(printf '%s' "$ROLE" | tr '[:upper:]' '[:lower:]')
IS_CONTRACT_OWNER=0
if printf '%s' "$ROLE_LC" | grep -qE '(^|[^a-z])(backend|api[-_]|platform|server|infra)' \
        || printf '%s' "$ROLE" | grep -q '后端'; then
    IS_CONTRACT_OWNER=1
fi

# ── Parse tool_name + relevant fields via env-passed input ─────────────
# Using env var (not heredoc) avoids the `python3 - <<EOF | pipe` trap
# where the heredoc steals python's stdin.
TOOL_NAME=$(SRG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('SRG_INPUT', ''))
    sys.stdout.write(str(d.get('tool_name', '')))
except Exception:
    pass
" 2>/dev/null) || exit 0

FILE_PATH=$(SRG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('SRG_INPUT', ''))
    ti = d.get('tool_input', {}) or {}
    sys.stdout.write(str(ti.get('file_path', '') if isinstance(ti, dict) else ''))
except Exception:
    pass
" 2>/dev/null) || exit 0

COMMAND=$(SRG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('SRG_INPUT', ''))
    ti = d.get('tool_input', {}) or {}
    sys.stdout.write(str(ti.get('command', '') if isinstance(ti, dict) else ''))
except Exception:
    pass
" 2>/dev/null) || exit 0

WORKSPACE_ROOT="${WORKSPACE_DIR:-/workspace}"
SERVICES_PATH="${WORKSPACE_ROOT}/shared/services.json"
if [ ! -f "$SERVICES_PATH" ] && [ -f /shared/services.json ]; then
    SERVICES_PATH=/shared/services.json
fi

is_service_runner() {
    [ -n "$AGENT_ID" ] || return 1
    SRG_SERVICES_PATH="$SERVICES_PATH" SRG_AGENT_ID="$AGENT_ID" python3 -c '
import json, os, sys
try:
    with open(os.environ["SRG_SERVICES_PATH"], encoding="utf-8") as handle:
        payload = json.load(handle)
    services = payload.get("services") if isinstance(payload, dict) else None
    if not isinstance(services, dict):
        sys.exit(1)
    agent_id = os.environ["SRG_AGENT_ID"]
    for service in services.values():
        if not isinstance(service, dict):
            continue
        runners = service.get("service_runners")
        if isinstance(runners, list) and agent_id in runners:
            sys.exit(0)
        if service.get("initializer_agent") == agent_id:
            sys.exit(0)
except (OSError, ValueError, TypeError, KeyError):
    pass
sys.exit(1)
' 2>/dev/null
}

is_exact_own_startup_path() {
    [ -n "$AGENT_ID" ] || return 1
    case "$1" in
        "/workspace/shared/startup_${AGENT_ID}.json"|\
        "/shared/startup_${AGENT_ID}.json"|\
        "${WORKSPACE_ROOT}/shared/startup_${AGENT_ID}.json")
            return 0
            ;;
    esac
    return 1
}

is_official_shared_path() {
    case "$1" in
        /workspace/shared|/workspace/shared/*|\
        /shared|/shared/*|\
        "${WORKSPACE_ROOT}"/shared|"${WORKSPACE_ROOT}"/shared/*)
            return 0
            ;;
    esac
    return 1
}

is_shared_path() {
    is_official_shared_path "$1" && return 0
    _candidate_real=$(SRG_PATH="$1" python3 -c '
import os
print(os.path.realpath(os.path.normpath(os.environ.get("SRG_PATH", ""))))
' 2>/dev/null) || return 1
    is_official_shared_path "$_candidate_real"
}

is_shared_root_file() {
    _path="$1"
    _name="$2"
    case "$_path" in
        "/workspace/shared/${_name}"|\
        "/shared/${_name}"|\
        "${WORKSPACE_ROOT}/shared/${_name}")
            return 0
            ;;
    esac
    return 1
}

is_orchestrator_owned_path() {
    is_shared_root_file "$1" services.json && return 0
    is_shared_root_file "$1" project_spec.json && return 0
    is_shared_root_file "$1" startup_manifest.json && return 0
    return 1
}

is_startup_fragment_path() {
    _startup_name=$(basename "$1" 2>/dev/null) || return 1
    case "$_startup_name" in startup_*.json) ;; *) return 1 ;; esac
    _startup_dir=$(dirname "$1" 2>/dev/null) || return 1
    case "$_startup_dir" in
        /workspace/shared|/shared|"${WORKSPACE_ROOT}"/shared)
            return 0
            ;;
    esac
    return 1
}

NORMALIZED_FILE_PATH=$(SRG_PATH="$FILE_PATH" python3 -c '
import os
path = os.environ.get("SRG_PATH", "")
print(os.path.normpath(os.path.abspath(path)) if path else "")
' 2>/dev/null) || NORMALIZED_FILE_PATH="$FILE_PATH"
REAL_FILE_PATH=$(SRG_PATH="$FILE_PATH" python3 -c '
import os
path = os.environ.get("SRG_PATH", "")
print(os.path.realpath(os.path.normpath(os.path.abspath(path))) if path else "")
' 2>/dev/null) || REAL_FILE_PATH="$NORMALIZED_FILE_PATH"

# ── Case 1: Edit / Write ────────────────────────────────────────────
# Two rejections:
#   1a. file_path under /workspace/shared/*  (existing shared-only-owner)
#   1b. file_path in own repo but names a contract artifact (v119.14
#       contract-fabrication guard) — any non-owner trying to define
#       API versions / endpoint overrides / schema specs themselves
#       instead of asking backend.
case "$TOOL_NAME" in
    Edit|Write|NotebookEdit|MultiEdit)
        if is_shared_path "$NORMALIZED_FILE_PATH" \
                || is_shared_path "$REAL_FILE_PATH"; then
                if ! is_official_shared_path "$NORMALIZED_FILE_PATH"; then
                    REJECT_REASON="non-canonical shared path $FILE_PATH resolves to $REAL_FILE_PATH"
                    REJECT_VARIANT="orchestrator-owned"
                elif is_orchestrator_owned_path "$NORMALIZED_FILE_PATH" \
                        || is_orchestrator_owned_path "$REAL_FILE_PATH"; then
                    REJECT_REASON="orchestrator-managed topology file $FILE_PATH"
                    REJECT_VARIANT="orchestrator-owned"
                elif is_startup_fragment_path "$NORMALIZED_FILE_PATH" \
                        || is_startup_fragment_path "$REAL_FILE_PATH"; then
                    if is_exact_own_startup_path "$NORMALIZED_FILE_PATH" \
                            && is_service_runner; then
                        exit 0
                    fi
                    REJECT_REASON="startup manifest $FILE_PATH is not owned by declared service runner $AGENT_ID"
                    REJECT_VARIANT="startup-ownership"
                elif [ "$IS_CONTRACT_OWNER" = "1" ]; then
                    exit 0
                else
                    REJECT_REASON="Edit/Write to $FILE_PATH"
                fi
        else
                # v119.14 — contract-fabrication check.
                # Match language-agnostic file name patterns that look
                # like API contract definitions (owner should be
                # contract-backend; everyone else must ask_peer).
                BN=$(basename "$FILE_PATH" 2>/dev/null)
                # Strip extension for name-matching.
                STEM="${BN%.*}"
                # Lowercase for case-insensitive match.
                STEM_LC=$(printf '%s' "$STEM" | tr '[:upper:]' '[:lower:]')
                # Allowed extensions (7 language families + industry):
                #   .ts .tsx .js .jsx .mjs .cjs .json .yaml .yml
                #   .py .go .java .rs .rb .php .kt .scala .cs
                #   .graphql .gql .proto
                EXT="${BN##*.}"
                case "$EXT" in
                    ts|tsx|js|jsx|mjs|cjs|json|yaml|yml|\
                    py|go|java|rs|rb|php|kt|scala|cs|\
                    graphql|gql|proto)
                        ;;
                    *)
                        # Unknown ext — not a contract artifact candidate.
                        exit 0
                        ;;
                esac
                # Contract-shape name match (two patterns, case-
                # insensitive via STEM_LC, language-agnostic):
                # 1. Industry-standard bare names: openapi.*, swagger.*
                # 2. api/endpoint/route + contract keyword as substring
                #    (works across camelCase, snake_case, PascalCase,
                #    combined forms like "apiVersionConfig").
                IS_FAB=0
                if printf '%s' "$STEM_LC" | grep -qE '^(openapi|swagger)([._-]|$)'; then
                    IS_FAB=1
                elif printf '%s' "$STEM_LC" | grep -qE '^(api|endpoint|route)'; then
                    # Must also contain a contract-shape keyword as
                    # substring (rules out innocent "apiClient" /
                    # "apiTypes" / "routeList").
                    if printf '%s' "$STEM_LC" | grep -qE '(version|spec|contract|schema|override|endpoints?|registry|catalog|map)'; then
                        IS_FAB=1
                    fi
                fi
                if [ "$IS_FAB" = "1" ]; then
                    # Not a contract file — exit silently if role is a
                    # contract-owner role (any role name containing
                    # backend/api/platform/server/infra).  Language-
                    # agnostic role match.
                    ROLE_LC=$(printf '%s' "$ROLE" | tr '[:upper:]' '[:lower:]')
                    if printf '%s' "$ROLE_LC" | grep -qE '(backend|api[-_]|platform|server|infra)' \
                            || printf '%s' "$ROLE" | grep -q '后端'; then
                        exit 0
                    fi
                    REJECT_REASON="fabricating API contract file $BN (role=$ROLE may not define API contract shape)"
                    REJECT_VARIANT="contract-fabrication"
                else
                    exit 0
                fi
        fi
        ;;

    # ── Case 2: Bash — only proven read-only shared commands ───────────
    Bash)
        [ -z "$COMMAND" ] && exit 0
        BASH_ACCESS=$(SRG_COMMAND="$COMMAND" \
            SRG_WORKSPACE_ROOT="$WORKSPACE_ROOT" python3 -c '
import os
import re
import shlex

command = os.environ.get("SRG_COMMAND", "")
workspace = os.environ.get("SRG_WORKSPACE_ROOT", "/workspace")
roots = {
    os.path.normpath("/workspace/shared"),
    os.path.normpath("/shared"),
    os.path.normpath(os.path.join(workspace, "shared")),
}
roots |= {os.path.realpath(root) for root in tuple(roots)}

def under_shared(path):
    if not path:
        return False
    expanded = os.path.expandvars(os.path.expanduser(path))
    if not os.path.isabs(expanded):
        expanded = os.path.abspath(expanded)
    lexical = os.path.normpath(expanded)
    real = os.path.realpath(lexical)
    return any(
        candidate == root or candidate.startswith(root + os.sep)
        for candidate in (lexical, real)
        for root in roots
    )

try:
    lexer = shlex.shlex(
        command,
        posix=True,
        punctuation_chars=";&|()<>",
    )
    lexer.whitespace_split = True
    lexer.commenters = ""
    tokens = list(lexer)
except ValueError:
    print("unsafe" if "shared" in command else "none")
    raise SystemExit

path_re = re.compile(r"/(?:[A-Za-z0-9._~+${}-]+/)*[A-Za-z0-9._~+${}-]*")
shared_seen = under_shared(os.getcwd())
assignment_to_shared = False
for token in tokens:
    candidates = path_re.findall(token)
    if token in {"shared", "./shared", "../shared"} or token.startswith(
        ("shared/", "./shared/", "../shared/")
    ):
        shared_seen = True
    if any(under_shared(candidate) for candidate in candidates):
        shared_seen = True
        if "=" in token and not token.startswith(("==", "!=")):
            assignment_to_shared = True

output_targets = []
for index, token in enumerate(tokens[:-1]):
    if ">" in token:
        output_targets.append(tokens[index + 1])

glob_output_target = any(
    any(marker in target for marker in "*?[")
    for target in output_targets
)
if glob_output_target:
    shared_seen = True

unsafe_syntax = (
    ("\n" in command or "\r" in command)
    or (
        bool(output_targets)
        and any(
            marker in command
            for marker in ("$(", "`", "$" + chr(39))
        )
    )
    or glob_output_target
)

if not shared_seen:
    print("unsafe" if unsafe_syntax else "none")
    raise SystemExit

safe_commands = {
    "[", "basename", "cat", "cut", "dirname", "du", "echo", "file",
    "grep", "head", "jq", "ls", "printf", "readlink", "realpath",
    "stat", "tail", "test", "tr", "wc",
}
unsafe = assignment_to_shared or unsafe_syntax
segments = []
current = []
for token in tokens:
    if token and set(token) <= set(";&|()"):
        if current:
            segments.append(current)
            current = []
    else:
        current.append(token)
if current:
    segments.append(current)

for segment in segments:
    if not segment:
        continue
    command_name = os.path.basename(segment[0])
    if command_name not in safe_commands:
        unsafe = True
    if command_name == "find" and any(
        value in segment
        for value in (
            "-delete", "-exec", "-execdir", "-fls", "-fprint",
            "-fprint0", "-fprintf", "-ok", "-okdir",
        )
    ):
        unsafe = True
    if command_name == "sed" and any(
        value == "-i"
        or value.startswith("-i")
        or value == "--in-place"
        or value.startswith("--in-place=")
        for value in segment[1:]
    ):
        unsafe = True
    for index, token in enumerate(segment[:-1]):
        if ">" in token and under_shared(segment[index + 1]):
            unsafe = True

print("unsafe" if unsafe else "read")
' 2>/dev/null) || BASH_ACCESS="unsafe"
        case "$BASH_ACCESS" in
            none|read)
                exit 0
                ;;
        esac
        REJECT_REASON="Bash access to shared is not provably read-only: $(printf '%s' "$COMMAND" | head -c 200)"
        REJECT_VARIANT="bash-shared-unsafe"
        ;;

    *)
        exit 0
        ;;
esac

if [ "${REJECT_VARIANT:-}" = "contract-fabrication" ]; then
cat >&2 <<EOF
[contract-guard] BLOCKED: fabricating API contract in own repo.
File "$BN" names a contract artifact (version list / endpoint
overrides / schema spec).  Contract shape must be defined ONCE in
/workspace/shared/contracts/api_spec.json by the backend owner — not
duplicated inside consumer repos.

role=$ROLE (contract-owner roles contain: backend/api/platform/
server/infra — yours does not).

Correct action:
  mcp__peer-comm__ask_peer(
    peer="<backend agent_id>",
    question="I need XXX API version/endpoint/schema.  Please write
    it into /workspace/shared/contracts/api_spec.json and notify me."
  )
  Then Read /workspace/shared/contracts/api_spec.json to consume
  the contract after it is written.

Bypass (rename if actually consumer-side):
  - apiClient.{ts,py,go,...}     — consumer HTTP client
  - apiTypes.{ts,py,...}          — consumer-side type aliases
  - <feature>Service.ts           — per-feature service wrapper
  - codegen/*                     — generated from shared/contracts/*

Blocked: $REJECT_REASON
EOF
elif [ "${REJECT_VARIANT:-}" = "startup-ownership" ]; then
cat >&2 <<EOF
[shared-guard] BLOCKED: startup manifest ownership violation.
Only an agent listed in services.json service_runners (or the service
initializer) may write its exact startup_<AGENT_ID>.json fragment.

AGENT_ID=$AGENT_ID
Blocked: $REJECT_REASON
EOF
elif [ "${REJECT_VARIANT:-}" = "orchestrator-owned" ]; then
cat >&2 <<EOF
[shared-guard] BLOCKED: orchestrator-managed shared topology is immutable.
services.json, project_spec.json, startup_manifest.json, and startup fragments
owned by another agent cannot be changed by worker agents.

AGENT_ID=$AGENT_ID AGENT_ROLE=$ROLE
Blocked: $REJECT_REASON
EOF
elif [ "${REJECT_VARIANT:-}" = "bash-shared-unsafe" ]; then
cat >&2 <<EOF
[shared-guard] BLOCKED: Bash access to shared is not provably read-only.
Use Read/Bash read-only commands to inspect shared data.  Contract owners must
use Write/Edit for contract artifacts.  Service runners must use Write/Edit
for their exact /workspace/shared/startup_<AGENT_ID>.json file.

AGENT_ID=$AGENT_ID AGENT_ROLE=$ROLE
Blocked: $REJECT_REASON
EOF
else
cat >&2 <<EOF
/workspace/shared/ is read-only for your role (AGENT_ROLE=$ROLE).
Only contract-owner roles (backend/api/platform/server/infra/后端)
may write contract artifacts (api_spec.json, contracts/, messages/).
services.json and project_spec.json remain orchestrator-managed.
shared/ is orchestrator-managed cross-agent comms — **not** a git
repo, **not** part of your workspace.

If you need an API contract change (new endpoint, schema update,
owner reassignment) or a service port registration, negotiate via
peer-comm instead of touching the file:

  mcp__peer-comm__ask_peer(
    peer="<backend agent_id>",
    question="I need <METHOD> <path> with <schema>. Please add to api_spec.json and publish."
  )

Blocked: $REJECT_REASON
EOF
fi
exit 2
