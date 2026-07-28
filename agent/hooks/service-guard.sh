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
# Generic detection failures degrade to exit 0 (silent skip).  Commands
# that can destroy a declared service are different: when services.json
# exists they must pass the ownership helper or fail closed.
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
        punctuation_chars=";&|()<>",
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


def _is_assignment(token):
    name, separator, _ = token.partition("=")
    return (
        bool(separator)
        and bool(name)
        and not name[0].isdigit()
        and name.replace("_", "a").isalnum()
    )


def _skip_options(tokens, cursor, options_with_value):
    while cursor < len(tokens):
        token = tokens[cursor]
        if token == "--":
            return cursor + 1
        if not token.startswith("-") or token == "-":
            return cursor
        option = token.split("=", 1)[0]
        cursor += 1
        if (
            option in options_with_value
            and "=" not in token
            and cursor < len(tokens)
        ):
            cursor += 1
    return cursor


def _is_redirection(token):
    return bool(token) and set(token) <= set("<>&")


def _skip_command_prefix(tokens, cursor):
    while cursor < len(tokens):
        if _is_assignment(tokens[cursor]):
            cursor += 1
            continue
        if (
            tokens[cursor].isdigit()
            and cursor + 1 < len(tokens)
            and _is_redirection(tokens[cursor + 1])
        ):
            cursor += 1
        if cursor < len(tokens) and _is_redirection(tokens[cursor]):
            cursor += 1
            if cursor < len(tokens):
                cursor += 1
            continue
        break
    return cursor


def _env_argv(tokens):
    cursor = 1
    options_with_value = {"-C", "--chdir", "--unset", "-u"}
    while cursor < len(tokens):
        token = tokens[cursor]
        if token in {"-S", "--split-string"}:
            if cursor + 1 >= len(tokens):
                return []
            return _tokens(tokens[cursor + 1]) + tokens[cursor + 2:]
        if token.startswith("-S") and token != "-S":
            return _tokens(token[2:]) + tokens[cursor + 1:]
        if token.startswith("--split-string="):
            return _tokens(token.split("=", 1)[1]) + tokens[cursor + 1:]
        if token == "--":
            return tokens[cursor + 1:]
        if token.startswith("-") and token != "-":
            option = token.split("=", 1)[0]
            cursor += 1
            if (
                option in options_with_value
                and "=" not in token
                and cursor < len(tokens)
            ):
                cursor += 1
            continue
        if _is_assignment(token):
            cursor += 1
            continue
        return tokens[cursor:]
    return []


def _command_argv(tokens):
    cursor = _skip_command_prefix(tokens, 0)

    wrapper_options = {
        "sudo": {"-C", "-D", "-g", "-h", "-p", "-R", "-T", "-u"},
        "command": set(),
        "exec": {"-a"},
        "nice": {"--adjustment", "-n"},
        "time": {"--format", "--output", "-f", "-o"},
    }
    while cursor < len(tokens):
        wrapper = _command_name(tokens[cursor])
        if wrapper == "env":
            tokens = _env_argv(tokens[cursor:])
            cursor = _skip_command_prefix(tokens, 0)
            continue
        if wrapper == "timeout":
            timeout_argv = tokens[cursor:]
            command_cursor = _skip_options(
                timeout_argv,
                1,
                {"--kill-after", "--signal", "-k", "-s"},
            )
            if command_cursor >= len(timeout_argv):
                return []
            tokens = timeout_argv[command_cursor + 1:]
            cursor = _skip_command_prefix(tokens, 0)
            continue
        if wrapper not in wrapper_options:
            break
        cursor = _skip_options(
            tokens,
            cursor + 1,
            wrapper_options[wrapper],
        )
        cursor = _skip_command_prefix(tokens, cursor)
    return tokens[cursor:]


def _is_playwright_cli(token):
    command = _command_name(token)
    return command == "playwright" or command.startswith("playwright@")


def _is_playwright_package(token):
    package = token.rsplit("npm:", 1)[-1]
    if package.startswith("@playwright/"):
        return True
    name = package.split("@", 1)[0]
    return name in {"playwright", "playwright-core"}


def _runner_argv(tokens):
    cursor = _skip_options(
        tokens,
        0,
        {"--call", "--package", "-c", "-p"},
    )
    return tokens[cursor:]


def _runner_call(tokens):
    cursor = 0
    while cursor < len(tokens):
        token = tokens[cursor]
        if token in {"-c", "--call"}:
            if cursor + 1 < len(tokens):
                return tokens[cursor + 1]
            return ""
        if token.startswith("--call="):
            return token.split("=", 1)[1]
        if not token.startswith("-") or token == "-":
            return ""
        option = token.split("=", 1)[0]
        cursor += 1
        if (
            option in {"--package", "-p"}
            and "=" not in token
            and cursor < len(tokens)
        ):
            cursor += 1
    return ""


def _manager_argv(tokens):
    cursor = _skip_options(
        tokens,
        1,
        {
            "--cache", "--filter", "--prefix", "--registry",
            "--dir", "--userconfig", "--workspace", "-C", "-w",
        },
    )
    return tokens[cursor:]


def _package_specs(tokens):
    cursor = 0
    options_with_value = {
        "--filter", "--prefix", "--registry", "--tag", "--workspace", "-w",
    }
    while cursor < len(tokens):
        token = tokens[cursor]
        if token == "--":
            yield from tokens[cursor + 1:]
            return
        if token.startswith("-") and token != "-":
            option = token.split("=", 1)[0]
            cursor += 1
            if (
                option in options_with_value
                and "=" not in token
                and cursor < len(tokens)
            ):
                cursor += 1
            continue
        yield token
        cursor += 1


def _browser_install(argv):
    return (
        len(argv) >= 2
        and _is_playwright_cli(argv[0])
        and argv[1].startswith("install")
    )


def _scan_segment(tokens, depth=0):
    argv = _command_argv(tokens)
    if not argv:
        return ""

    command = _command_name(argv[0])
    args = argv[1:]

    if _browser_install(argv):
        return "Playwright browser installation"

    if command in {"npx", "pnpx"}:
        call = _runner_call(args)
        if call and depth < 3:
            reason = _scan(call, depth + 1)
            if reason:
                return reason
        if _browser_install(_runner_argv(args)):
            return "Playwright browser installation"

    if command in {"npm", "pnpm", "yarn"}:
        manager_argv = _manager_argv(argv)
        if manager_argv:
            subcommand = manager_argv[0]
            subcommand_args = manager_argv[1:]
            if (
                command == "yarn"
                and subcommand == "workspace"
                and len(subcommand_args) >= 2
            ):
                subcommand = subcommand_args[1]
                subcommand_args = subcommand_args[2:]
            if (
                subcommand in {"add", "i", "install"}
                and any(
                    _is_playwright_package(package)
                    for package in _package_specs(subcommand_args)
                )
            ):
                return "Playwright package installation"
            if subcommand in {"dlx", "exec", "x"}:
                call = _runner_call(subcommand_args)
                if call and depth < 3:
                    reason = _scan(call, depth + 1)
                    if reason:
                        return reason
                if _browser_install(_runner_argv(subcommand_args)):
                    return "Playwright browser installation"

    if command in {"bash", "sh", "zsh"} and depth < 3:
        for cursor, option in enumerate(args):
            if (
                option.startswith("-")
                and not option.startswith("--")
                and "c" in option[1:]
                and cursor + 1 < len(args)
            ):
                return _scan(args[cursor + 1], depth + 1)

    if command == "eval" and args and depth < 3:
        return _scan(" ".join(args), depth + 1)

    if command == "svc-start" and len(args) >= 4 and depth < 3:
        return _scan_segment(args[3:], depth + 1)
    return ""


def _backtick_commands(text):
    in_single = False
    in_double = False
    escaped = False
    command = None

    for char in text:
        if command is not None:
            if escaped:
                command.append(char)
                escaped = False
            elif char == "\\":
                command.append(char)
                escaped = True
            elif char == "`":
                yield "".join(command)
                command = None
            else:
                command.append(char)
            continue

        if escaped:
            escaped = False
        elif char == "\\" and not in_single:
            escaped = True
        elif char == "'" and not in_double:
            in_single = not in_single
        elif char == '"' and not in_single:
            in_double = not in_double
        elif char == "`" and not in_single:
            command = []


def _strip_shell_comments(text):
    result = []
    in_single = False
    in_double = False
    escaped = False
    cursor = 0

    while cursor < len(text):
        char = text[cursor]
        if escaped:
            result.append(char)
            escaped = False
            cursor += 1
            continue
        if char == "\\" and not in_single:
            result.append(char)
            escaped = True
            cursor += 1
            continue
        if char == "'" and not in_double:
            in_single = not in_single
        elif char == '"' and not in_single:
            in_double = not in_double
        elif (
            char == "#"
            and not in_single
            and not in_double
            and (
                cursor == 0
                or text[cursor - 1].isspace()
                or text[cursor - 1] in ";&|()<>"
            )
        ):
            newline = text.find("\n", cursor)
            if newline < 0:
                break
            result.append("\n")
            cursor = newline + 1
            continue
        result.append(char)
        cursor += 1
    return "".join(result)


def _scan(text, depth=0):
    text = _strip_shell_comments(text)
    if depth < 3:
        for command in _backtick_commands(text):
            reason = _scan(command, depth + 1)
            if reason:
                return reason
    for segment in _segments(text):
        reason = _scan_segment(segment, depth)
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

# ── Bounded network probe guard ──────────────────────────────────────
# A read-only HTTP probe can still occupy an agent turn forever when the
# target accepts a connection but never completes the response.  Require a
# positive curl/wget timeout, either on the client itself or through the
# coreutils timeout wrapper.  Parse executable tokens instead of grepping so
# documentation searches and quoted examples remain allowed.
UNBOUNDED_NETWORK_PROBE=$(SG_COMMAND="$COMMAND" python3 - <<'PY'
import os
import re
import shlex


_SEPARATORS = set(";&|()<>{}")
_CONTROL_WORDS = {
    "!", "do", "done", "elif", "else", "fi", "if", "then",
    "until", "while", "{", "}",
}
_DURATION = re.compile(r"(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)[smhd]?")


def _tokens(text):
    lexer = shlex.shlex(
        text,
        posix=True,
        punctuation_chars=";&|()<>{}",
    )
    lexer.whitespace_split = True
    lexer.commenters = ""
    return list(lexer)


def _segments(text):
    current = []
    for token in _tokens(text):
        if token and set(token) <= _SEPARATORS:
            if current:
                yield current
                current = []
        else:
            current.append(token)
    if current:
        yield current


def _command_name(token):
    return token.rsplit("/", 1)[-1]


def _is_assignment(token):
    name, separator, _ = token.partition("=")
    return (
        bool(separator)
        and bool(name)
        and not name[0].isdigit()
        and name.replace("_", "a").isalnum()
    )


def _is_redirection(token):
    return bool(token) and set(token) <= set("<>&")


def _skip_prefix(tokens, cursor=0):
    while cursor < len(tokens):
        token = tokens[cursor]
        if token in _CONTROL_WORDS or _is_assignment(token):
            cursor += 1
            continue
        if (
            token.isdigit()
            and cursor + 1 < len(tokens)
            and _is_redirection(tokens[cursor + 1])
        ):
            cursor += 1
        if cursor < len(tokens) and _is_redirection(tokens[cursor]):
            cursor += 1
            if cursor < len(tokens):
                cursor += 1
            continue
        break
    return cursor


def _skip_options(tokens, cursor, options_with_value):
    while cursor < len(tokens):
        token = tokens[cursor]
        if token == "--":
            return cursor + 1
        if not token.startswith("-") or token == "-":
            return cursor
        option = token.split("=", 1)[0]
        cursor += 1
        if (
            option in options_with_value
            and "=" not in token
            and cursor < len(tokens)
        ):
            cursor += 1
    return cursor


def _positive_duration(value):
    if not _DURATION.fullmatch(value):
        return False
    return float(value[:-1] if value[-1:] in "smhd" else value) > 0


def _env_argv(tokens):
    cursor = 1
    while cursor < len(tokens):
        token = tokens[cursor]
        if token == "--":
            return tokens[cursor + 1:]
        if token in {"-u", "--unset", "-C", "--chdir"}:
            cursor += 2
            continue
        if token.startswith("-") and token != "-":
            cursor += 1
            continue
        if _is_assignment(token):
            cursor += 1
            continue
        return tokens[cursor:]
    return []


def _unwrap(tokens, inherited_timeout=False):
    timeout_is_bounded = inherited_timeout
    wrappers = {
        "exec": {"-a"},
        "nice": {"--adjustment", "-n"},
        "sudo": {"-C", "-D", "-g", "-h", "-p", "-R", "-T", "-u"},
        "time": {"--format", "--output", "-f", "-o"},
    }
    while tokens:
        cursor = _skip_prefix(tokens)
        tokens = tokens[cursor:]
        if not tokens:
            return [], timeout_is_bounded
        command = _command_name(tokens[0])
        if command == "env":
            tokens = _env_argv(tokens)
            continue
        if command == "command":
            cursor = 1
            while cursor < len(tokens):
                option = tokens[cursor]
                if option == "--":
                    cursor += 1
                    break
                if not option.startswith("-") or option == "-":
                    break
                option_body = option[1:]
                if "v" in option_body or "V" in option_body:
                    return [], timeout_is_bounded
                if set(option_body) - {"p"}:
                    return [], timeout_is_bounded
                cursor += 1
            tokens = tokens[cursor:]
            continue
        if command == "timeout":
            cursor = _skip_options(
                tokens,
                1,
                {"--kill-after", "--signal", "-k", "-s"},
            )
            if cursor >= len(tokens):
                return [], timeout_is_bounded
            timeout_is_bounded = (
                timeout_is_bounded or _positive_duration(tokens[cursor])
            )
            tokens = tokens[cursor + 1:]
            continue
        if command not in wrappers:
            return tokens, timeout_is_bounded
        cursor = _skip_options(tokens, 1, wrappers[command])
        tokens = tokens[cursor:]
    return [], timeout_is_bounded


def _short_option_value(token, short_option, flag_options):
    option_body = token[1:]
    target = short_option[1:]
    for position, option in enumerate(option_body):
        if option == target:
            return True, option_body[position + 1:]
        if option not in flag_options:
            return False, ""
    return False, ""


def _has_positive_option(
    args,
    long_option,
    short_option,
    short_flag_options,
):
    last_value = None
    cursor = 0
    while cursor < len(args):
        token = args[cursor]
        if token == "--":
            break
        if token in {long_option, short_option}:
            last_value = args[cursor + 1] if cursor + 1 < len(args) else ""
            cursor += 2
            continue
        elif token.startswith(long_option + "="):
            last_value = token.split("=", 1)[1]
        elif token.startswith("-") and not token.startswith("--"):
            matched, attached = _short_option_value(
                token,
                short_option,
                short_flag_options,
            )
            if matched:
                if attached:
                    last_value = attached
                else:
                    last_value = (
                        args[cursor + 1]
                        if cursor + 1 < len(args)
                        else ""
                    )
                    cursor += 1
        cursor += 1
    return last_value is not None and _positive_duration(last_value)


def _backtick_commands(text):
    in_single = False
    in_double = False
    escaped = False
    command = None
    for char in text:
        if command is not None:
            if escaped:
                command.append(char)
                escaped = False
            elif char == "\\":
                command.append(char)
                escaped = True
            elif char == "`":
                yield "".join(command)
                command = None
            else:
                command.append(char)
            continue
        if escaped:
            escaped = False
        elif char == "\\" and not in_single:
            escaped = True
        elif char == "'" and not in_double:
            in_single = not in_single
        elif char == '"' and not in_single:
            in_double = not in_double
        elif char == "`" and not in_single:
            command = []


def _dollar_commands(text):
    in_single = False
    in_double = False
    escaped = False
    cursor = 0
    while cursor + 1 < len(text):
        char = text[cursor]
        if escaped:
            escaped = False
            cursor += 1
            continue
        if char == "\\" and not in_single:
            escaped = True
            cursor += 1
            continue
        if char == "'" and not in_double:
            in_single = not in_single
            cursor += 1
            continue
        if char == '"' and not in_single:
            in_double = not in_double
            cursor += 1
            continue
        if (
            not in_single
            and text[cursor:cursor + 2] == "$" + "("
            and text[cursor:cursor + 3] != "$" + "(("
        ):
            start = cursor + 2
            inner = start
            depth = 1
            inner_single = False
            inner_double = False
            inner_escaped = False
            while inner < len(text):
                current = text[inner]
                if inner_escaped:
                    inner_escaped = False
                elif current == "\\" and not inner_single:
                    inner_escaped = True
                elif current == "'" and not inner_double:
                    inner_single = not inner_single
                elif current == '"' and not inner_single:
                    inner_double = not inner_double
                elif not inner_single and not inner_double:
                    if current == "(":
                        depth += 1
                    elif current == ")":
                        depth -= 1
                        if depth == 0:
                            yield text[start:inner]
                            cursor = inner
                            break
                inner += 1
        cursor += 1


def _xargs_argv(args):
    cursor = _skip_options(
        args,
        0,
        {
            "--arg-file", "--delimiter", "--eof", "--max-args",
            "--max-chars", "--max-lines", "--max-procs", "--replace",
            "-a", "-d", "-E", "-I", "-L", "-n", "-P", "-s",
        },
    )
    return args[cursor:]


def _scan_segment(tokens, inherited_timeout=False, depth=0):
    argv, timeout_is_bounded = _unwrap(tokens, inherited_timeout)
    if not argv:
        return ""
    command = _command_name(argv[0])
    args = argv[1:]
    if command == "curl":
        if timeout_is_bounded or _has_positive_option(
            args,
            "--max-time",
            "-m",
            {"f", "I", "k", "L", "s", "S"},
        ):
            return ""
        return "curl command has no finite explicit timeout"
    if command == "wget":
        if timeout_is_bounded or _has_positive_option(
            args,
            "--timeout",
            "-T",
            {"q"},
        ):
            return ""
        return "wget command has no finite explicit timeout"
    if command == "xargs" and args and depth < 3:
        return _scan_segment(
            _xargs_argv(args), timeout_is_bounded, depth + 1,
        )
    if (
        command == "busybox"
        and args
        and _command_name(args[0]) in {"curl", "wget"}
        and depth < 3
    ):
        return _scan_segment(args, timeout_is_bounded, depth + 1)
    if command in {"bash", "sh", "zsh"} and depth < 3:
        for cursor, option in enumerate(args):
            if (
                option.startswith("-")
                and not option.startswith("--")
                and "c" in option[1:]
                and cursor + 1 < len(args)
            ):
                return _scan(
                    args[cursor + 1], timeout_is_bounded, depth + 1,
                )
    if command == "eval" and args and depth < 3:
        return _scan(" ".join(args), timeout_is_bounded, depth + 1)
    if command == "svc-start" and len(args) >= 4 and depth < 3:
        return _scan_segment(args[3:], timeout_is_bounded, depth + 1)
    return ""


def _scan(text, inherited_timeout=False, depth=0):
    if depth < 3:
        for command in _dollar_commands(text):
            reason = _scan(command, inherited_timeout, depth + 1)
            if reason:
                return reason
        for command in _backtick_commands(text):
            reason = _scan(command, inherited_timeout, depth + 1)
            if reason:
                return reason
    for segment in _segments(text):
        reason = _scan_segment(segment, inherited_timeout, depth)
        if reason:
            return reason
    return ""


try:
    print(_scan(os.environ.get("SG_COMMAND", "")))
except (TypeError, ValueError):
    pass
PY
) || UNBOUNDED_NETWORK_PROBE=""

if [ -n "$UNBOUNDED_NETWORK_PROBE" ]; then
    cat >&2 <<EOF
[network-timeout-guard] BLOCKED: $UNBOUNDED_NETWORK_PROBE.
Every curl/wget probe must have a positive explicit timeout so a stalled
endpoint cannot occupy the agent indefinitely.  Use one of:
  curl --connect-timeout 2 --max-time 10 -sf http://localhost:<port>/
  wget --timeout=10 -qO- http://localhost:<port>/
  timeout 10 curl -sf http://localhost:<port>/

Blocked command: $(printf '%s' "$COMMAND" | head -c 400)
EOF
    exit 2
fi

# ── Service ownership guard ──────────────────────────────────────────
# services.json assigns process-lifecycle authority to service_runners
# (plus initializer_agent).  Repo collaborators may edit the same files,
# but cannot stop/restart the process or kill its listening port/PID.
#
# The grep is deliberately only a cheap candidate filter.  Parsing and
# authorization live in service_ownership.py so shell wrappers, options,
# service ports and listening PIDs are handled in one place.
_SERVICE_MAP="${WORKSPACE_DIR:-/workspace}/shared/services.json"
_OWNERSHIP_HELPER="${SERVICE_OWNERSHIP_HELPER:-/opt/agent/agent_server/service_ownership.py}"
if [ -f "$_SERVICE_MAP" ] && \
        printf '%s' "$COMMAND" | grep -qE \
        '(^|[[:space:];&|])([^[:space:];&|]*/)?(fuser|kill|svc-stop|svc-restart)([[:space:]]|$)'; then
    if [ ! -f "$_OWNERSHIP_HELPER" ]; then
        echo "[service-ownership] BLOCKED: ownership helper missing: $_OWNERSHIP_HELPER" >&2
        exit 2
    fi

    _OWNERSHIP_REASON=$(python3 "$_OWNERSHIP_HELPER" guard-command \
        "$_SERVICE_MAP" "${AGENT_ID:-}" "$COMMAND" 2>&1)
    _OWNERSHIP_RC=$?
    if [ "$_OWNERSHIP_RC" -ne 0 ]; then
        printf '%s\n' "$_OWNERSHIP_REASON" >&2
        exit 2
    fi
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
