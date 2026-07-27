#!/bin/bash
# service-guard — PreToolUse hook (Bash matcher) v119.14.
#
# Reject commands that spawn detached processes without going through
# svc-start.  Language/framework-agnostic: we do NOT enumerate
# vite/next/uvicorn/gunicorn/tsx/etc.  We look for BEHAVIOR patterns
# that indicate "detach from the foreground shell":
#
#   - `nohup ...`                    (POSIX detach)
#   - `... &` at end of line/pipe   (bare background, not `&&`)
#   - `disown`                       (remove from job table)
#   - `setsid ...`                   (new session, detach)
#   - `tmux new-session -d`          (detached tmux)
#   - `screen -d -m`                 (detached screen)
#   - `exec ... &`                   (replace shell + background)
#
# Any of these, regardless of what they run, must instead go through
# `svc-start <name> <port> <cwd> <cmd...>` so supervisord owns the
# lifecycle.  Rationale: agent cannot manage its own long-running
# services reliably (orphans, port drift, PID loss, pkill collision
# with the A2A server).  supervisord does.
#
# Bypass: command starts with (or contains at top level) `svc-start`.
#
# Input: JSON on stdin ({tool_name, tool_input.command}).
# Exit 2 = block with stderr shown to LLM.  Exit 0 = allow.
# All failure modes degrade to exit 0 (silent skip) — do not break the
# agent over a hook bug.
set -u

INPUT=$(cat 2>/dev/null) || exit 0

TOOL_NAME=$(SG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('SG_INPUT', ''))
    sys.stdout.write(str(d.get('tool_name', '')))
except Exception:
    pass
" 2>/dev/null) || exit 0

case "$TOOL_NAME" in
    Bash|bash|BashTool|bash_tool) ;;
    *) exit 0 ;;
esac

COMMAND=$(SG_INPUT="$INPUT" python3 -c "
import json, os, sys
try:
    d = json.loads(os.environ.get('SG_INPUT', ''))
    ti = d.get('tool_input', {}) or {}
    sys.stdout.write(str(ti.get('command', '') if isinstance(ti, dict) else ''))
except Exception:
    pass
" 2>/dev/null) || exit 0

[ -z "$COMMAND" ] && exit 0

# ── Playwright install guard ──────────────────────────────────────────
# The orchestrator image already ships one matched Playwright runtime and
# browser cache.  Installing another CLI/package in a delivery workspace can
# shadow that runtime and make it look for a different browser revision.
# Detect both direct commands and common wrappers (sudo/env/bash -lc/svc-start)
# before the generic svc-start bypass below.
PLAYWRIGHT_INSTALL_REASON=$(SG_COMMAND="$COMMAND" python3 - <<'PY'
import os
import shlex


def _tokens(text):
    lexer = shlex.shlex(
        text,
        posix=True,
        punctuation_chars=";&|()",
    )
    lexer.whitespace_split = True
    lexer.commenters = ""
    return list(lexer)


def _segments(text):
    current = []
    for token in _tokens(text):
        if token and set(token) <= set(";&|()"):
            if current:
                yield current
                current = []
        else:
            current.append(token)
    if current:
        yield current


def _command_name(token):
    return token.rsplit("/", 1)[-1]


def _is_playwright_cli(token):
    return token == "playwright" or token.startswith("playwright@")


def _is_playwright_package(token):
    if token.startswith("@playwright/"):
        return True
    name = token.split("@", 1)[0]
    return name in {"playwright", "playwright-core"}


def _scan_segment(tokens):
    for index, token in enumerate(tokens):
        command = _command_name(token)

        if command == "npx":
            cursor = index + 1
            while cursor < len(tokens) and tokens[cursor].startswith("-"):
                option = tokens[cursor]
                if option in {"--package", "-p"} and cursor + 1 < len(tokens):
                    cursor += 2
                else:
                    cursor += 1
            if cursor < len(tokens) and _is_playwright_cli(tokens[cursor]):
                cursor += 1
                if (
                    cursor < len(tokens)
                    and tokens[cursor].startswith("install")
                ):
                    return "Playwright browser installation"

        if command in {"npm", "pnpm", "yarn"}:
            cursor = index + 1
            options_with_value = {
                "--cache", "--prefix", "--registry", "--userconfig",
            }
            while cursor < len(tokens) and tokens[cursor].startswith("-"):
                option = tokens[cursor].split("=", 1)[0]
                cursor += 1
                if (
                    option in options_with_value
                    and "=" not in tokens[cursor - 1]
                    and cursor < len(tokens)
                ):
                    cursor += 1
            if (
                cursor < len(tokens)
                and tokens[cursor] in {"add", "i", "install"}
                and any(
                    _is_playwright_package(arg)
                    for arg in tokens[cursor + 1:]
                )
            ):
                return "Playwright package installation"
    return ""


def _scan(text, depth=0):
    for segment in _segments(text):
        reason = _scan_segment(segment)
        if reason:
            return reason
        if depth < 2:
            for token in segment:
                if any(char.isspace() for char in token):
                    reason = _scan(token, depth + 1)
                    if reason:
                        return reason
    return ""


try:
    print(_scan(os.environ.get("SG_COMMAND", "")))
except (TypeError, ValueError):
    pass
PY
) || PLAYWRIGHT_INSTALL_REASON=""

if [ -n "$PLAYWRIGHT_INSTALL_REASON" ]; then
    cat >&2 <<EOF
[playwright-install-guard] BLOCKED: $PLAYWRIGHT_INSTALL_REASON is not
allowed.  The container image already has Playwright and Chromium
pre-installed as one version-matched runtime at:
  /usr/local/lib/node_modules/playwright
  /opt/playwright-browsers

Use the pre-installed runtime directly.  Commands such as
\`npx playwright test\` and \`npx playwright --version\` remain allowed.
Do not run \`npx playwright install*\` or add/install Playwright packages.

Blocked command: $(printf '%s' "$COMMAND" | head -c 400)
EOF
    exit 2
fi

# ── Bypass: any svc-start token in command line allows it ─────────────
# Match svc-start as a command token (not as substring of another
# identifier).  Covers "svc-start ..." at start, after ;/&&/|, or
# after env-var prefix like "PORT=3001 svc-start ...".
if printf '%s' "$COMMAND" | grep -qE '(^|[[:space:];&|])svc-start[[:space:]]'; then
    exit 0
fi

# ── Behavior-based detection (language-agnostic) ─────────────────────
REASON=""

# 1. nohup
if printf '%s' "$COMMAND" | grep -qE '(^|[[:space:];&|])nohup[[:space:]]'; then
    REASON="uses \`nohup\` to detach from shell"
fi

# 2. setsid
if [ -z "$REASON" ] && \
        printf '%s' "$COMMAND" | grep -qE '(^|[[:space:];&|])setsid[[:space:]]'; then
    REASON="uses \`setsid\` to detach from shell"
fi

# 3. disown (anywhere as a command token)
if [ -z "$REASON" ] && \
        printf '%s' "$COMMAND" | grep -qE '(^|[[:space:];&|])disown([[:space:]]|$)'; then
    REASON="uses \`disown\` to detach job"
fi

# 4. tmux new-session -d (detached)
if [ -z "$REASON" ] && \
        printf '%s' "$COMMAND" | grep -qE '(^|[[:space:];&|])tmux[[:space:]]+(new-session|new)[[:space:]].*-d'; then
    REASON="uses \`tmux new -d\` to run service detached"
fi

# 5. screen -d -m
if [ -z "$REASON" ] && \
        printf '%s' "$COMMAND" | grep -qE '(^|[[:space:];&|])screen[[:space:]]+.*-d[[:space:]]*-m'; then
    REASON="uses \`screen -dm\` to run service detached"
fi

# 6. bare `&` background (not `&&`, `&>`, `2>&1`).
# A bare ampersand detaches the preceding command from the foreground.
# We block ANY such use — svc-start owns backgrounding via supervisord.
# If the agent needs a short-lived parallel diagnostic, it can use
# subshells + wait, or run sequentially.  No whitelist: we'd rather
# reject a legitimate `curl ... &` than let a rogue `./myserver &`
# through.
if [ -z "$REASON" ]; then
    # Bare & detection: `&` followed by whitespace/newline/semicolon/end,
    # not preceded by `&` (would be `&&`), `>` (would be `&>` or `2>&1`),
    # or `|` (pipeline edge case).
    # Uses python3 for portable regex across GNU/BSD.
    HAS_BARE_AMP=$(printf '%s' "$COMMAND" | python3 -c "
import sys, re
cmd = sys.stdin.read()
# Look for bare & — not &&, not &>, not 2>&1, not >&1.
# Match: any & that is NOT preceded by & > | and IS followed by space/;/\$/newline
if re.search(r'(?<![&>|])&(?:\s|;|\$|\n|$)', cmd):
    print('YES')
" 2>/dev/null)
    if [ "$HAS_BARE_AMP" = "YES" ]; then
        REASON="ends with a bare \`&\` (backgrounds a process outside supervisord)"
    fi
fi

# 7. exec ... & (exec + background)
if [ -z "$REASON" ] && \
        printf '%s' "$COMMAND" | grep -qE '(^|[[:space:];&|])exec[[:space:]].*&([[:space:]]|$)'; then
    REASON="uses \`exec ... &\` to replace shell with background process"
fi

[ -z "$REASON" ] && exit 0

cat >&2 <<EOF
[service-guard] BLOCKED: this command $REASON without going through
svc-start.  Long-running services MUST be registered with supervisord
via svc-start so:
  - they auto-restart on crash
  - their port is validated against services.json (not framework default)
  - their logs are discoverable via \`svc-logs <name>\`
  - they do not orphan on agent-side pkill / circuit-breaker fires

Rewrite as:
  svc-start <name> \$MY_SERVICE_PORT <cwd> <command... --port \$MY_SERVICE_PORT>

Works for any language/framework (node, python, java, go, rust, etc.).
The point is NOT the framework — the point is supervisord takes over
lifecycle after your command exits.  Name+port+cwd come from
\`/workspace/shared/services.json\` (consensus-owned).

If you really need a short-lived background job (parallel curl, sleep
for a timer), use a whitelisted short-lived binary instead of spawning
a service.

Blocked command: $(printf '%s' "$COMMAND" | head -c 400)
EOF
exit 2
