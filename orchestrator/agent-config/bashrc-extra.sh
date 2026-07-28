# ─────────────────────────────────────────────────────────────
# HiveCore agent shell helpers — service management
#
# `svc-*` (preferred): supervisord-backed service management with
#   - reliable PID tracking (no more "pkill -f pattern" misses
#     when java has multiple child procs, or maven/spring wrapper
#     launches a grandchild that pattern doesn't match)
#   - auto-restart on crash (crashed server restarts itself,
#     agent doesn't have to notice and re-launch)
#   - per-service stdout/stderr log files with rotation
#   - uniform interface across Java / Python / Node / Go / Rust
#
# `start-bg` / `stop-port` (legacy): kept for prompts that still
# reference them; forwards to the old nohup pattern.  Prefer svc-*
# for new work.
#
# Install is lazy (first call to svc-* triggers `pip install
# supervisor` via Aliyun mirror, ~5s) and cached via the sentinel
# /tmp/.supervisord-ready so subsequent shells skip.
# ─────────────────────────────────────────────────────────────

_svc_authorize() {
    local name="${1:-}" port="${2:--}"
    local svc_json="${WORKSPACE_DIR:-/workspace}/shared/services.json"
    if [ ! -f "$svc_json" ]; then
        return 0
    fi
    local helper="${SERVICE_OWNERSHIP_HELPER:-/opt/agent/agent_server/service_ownership.py}"
    if [ ! -f "$helper" ]; then
        echo "[svc] FAIL: service ownership helper missing: $helper" >&2
        return 1
    fi
    python3 "$helper" check-service \
        "$svc_json" "${AGENT_ID:-}" "$name" "$port"
}

_svc_supervisorctl_pid_reachable() {
    local timeout_seconds="${SVC_SUPERVISORCTL_TIMEOUT_SECONDS:-3}"
    python3 - "$timeout_seconds" <<'PY'
import subprocess
import sys

try:
    timeout_seconds = float(sys.argv[1])
except (TypeError, ValueError):
    timeout_seconds = 3.0
if timeout_seconds <= 0:
    timeout_seconds = 3.0

try:
    result = subprocess.run(
        [
            "supervisorctl",
            "-c",
            "/tmp/supervisor/supervisord.conf",
            "pid",
        ],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=timeout_seconds,
        check=False,
    )
except subprocess.TimeoutExpired:
    print("[svc] supervisorctl pid probe timed out", file=sys.stderr)
    raise SystemExit(1)
except OSError:
    raise SystemExit(1)
raise SystemExit(result.returncode)
PY
}

_svc_clear_stale_supervisor_state() {
    local pidfile=/tmp/supervisor/supervisord.pid
    local socket=/tmp/supervisor/supervisor.sock
    local stale_pid=""
    if [ ! -f "$pidfile" ]; then
        return 0
    fi
    read -r stale_pid < "$pidfile" || true
    case "$stale_pid" in
        ''|*[!0-9]*) ;;
        *)
            if kill -0 "$stale_pid" 2>/dev/null; then
                return 1
            fi
            ;;
    esac
    rm -f "$pidfile" "$socket" /tmp/.supervisord-ready
    echo "[svc] cleared stale supervisord pid/socket state" >&2
    return 0
}

_svc_ensure_supervisord_locked() {
    if [ -f /tmp/.supervisord-ready ]; then
        if _svc_supervisorctl_pid_reachable; then
            return 0
        fi
        rm -f /tmp/.supervisord-ready
        _svc_clear_stale_supervisor_state || true
    fi
    # Self-heal PATH: image-baked start.sh in older agent images
    # (e.g. vBeta-b928471b) did not inject ~/.local/bin into the
    # /usr/local/bin/svc-* wrappers' PATH. Without this, an already
    # pip-installed supervisord at ~/.local/bin/supervisord is invisible
    # and svc-start triggers an unnecessary (and PEP-668-blocked)
    # reinstall. Adding the path here makes svc-start work even on
    # older images, no rebuild needed.
    case ":$PATH:" in
        *":$HOME/.local/bin:"*) ;;
        *) export PATH="$HOME/.local/bin:$PATH" ;;
    esac
    if ! command -v supervisord >/dev/null 2>&1; then
        # 兜底安装 —— sidecar start.sh 应已预装,这里只是 fallback。
        # 必须带 --break-system-packages(Python 3.11+ PEP 668 默认拒绝
        # 系统 site-packages 写入)和 --user(装到 ~/.local/bin,跟 PATH
        # 注入对齐)。stderr 透传给调用方,失败时 agent 才能看到根因
        # (旧版本吞了所有输出,agent 烧 30+ turn 在 supervisorctl 上
        # 瞎试)。
        echo "[svc] supervisord missing; installing via pip (--break-system-packages --user)..." >&2
        if ! pip3 install --break-system-packages --user --quiet \
                -i https://mirrors.aliyun.com/pypi/simple/ \
                supervisor >&2; then
            echo "[svc] pip install supervisor failed — manually fix with:" >&2
            echo "[svc]   pip3 install --break-system-packages --user supervisor" >&2
            return 1
        fi
        # 装好后再确认 PATH 能找到(--user 装到 ~/.local/bin)。
        command -v supervisord >/dev/null 2>&1 || {
            echo "[svc] supervisor installed but supervisord not on PATH; expected ~/.local/bin in PATH" >&2
            return 1
        }
    fi
    mkdir -p /tmp/supervisor /tmp/supervisor/conf.d
    cat > /tmp/supervisor/supervisord.conf <<'CONF'
[supervisord]
nodaemon=false
logfile=/tmp/supervisor/supervisord.log
pidfile=/tmp/supervisor/supervisord.pid
childlogdir=/tmp/supervisor
loglevel=info

[unix_http_server]
file=/tmp/supervisor/supervisor.sock

[supervisorctl]
serverurl=unix:///tmp/supervisor/supervisor.sock

[rpcinterface:supervisor]
supervisor.rpcinterface_factory=supervisor.rpcinterface:make_main_rpcinterface

[include]
files = /tmp/supervisor/conf.d/*.conf
CONF
    if ! _svc_supervisorctl_pid_reachable; then
        _svc_clear_stale_supervisor_state || true
        # fd 9 owns the bootstrap flock.  A daemon must not inherit it,
        # otherwise later svc-* calls block after this shell exits.
        if ! supervisord -c /tmp/supervisor/supervisord.conf \
                9>&- \
                </dev/null \
                >>/tmp/supervisor/supervisord-bootstrap.log 2>&1; then
            # A concurrent/external bootstrap may have won between our
            # initial pid probe and this start attempt.  Trust the control
            # socket, not the losing supervisord command's exit status.
            if ! _svc_supervisorctl_pid_reachable; then
                echo "[svc] supervisord failed to start; see " \
                    "/tmp/supervisor/supervisord-bootstrap.log" >&2
                return 1
            fi
        else
            sleep 1
        fi
    fi
    if ! _svc_supervisorctl_pid_reachable; then
        echo "[svc] supervisorctl cannot connect after supervisord start" >&2
        rm -f /tmp/.supervisord-ready
        return 1
    fi
    touch /tmp/.supervisord-ready
    return 0
}

_svc_ensure_supervisord() {
    local lock_timeout_seconds="${SVC_SUPERVISOR_LOCK_TIMEOUT_SECONDS:-10}"
    mkdir -p /tmp/supervisor
    (
        if ! flock -x -w "$lock_timeout_seconds" 9; then
            printf '[svc] supervisor bootstrap lock timed out after %ss\n' \
                "$lock_timeout_seconds" >&2
            exit 1
        fi
        _svc_ensure_supervisord_locked
    ) 9>/tmp/supervisor/.bootstrap.lock
}

# svc-start <name> <port> <cwd> <command...>
#   Register + start a service under supervisord.  Auto-restarts on
#   crash.  Idempotent — re-calling updates config + restarts.
# Example:
#   svc-start backend 8000 /workspace/backend npm run start
svc-start() {
    local name="${1:-}" port="${2:-}" cwd="${3:-}"
    if [ "$#" -ge 3 ]; then
        shift 3
    fi
    local cmd="$*"
    if [ -z "$name" ] || [ -z "$port" ] || [ -z "$cwd" ] \
            || [ -z "$cmd" ]; then
        echo "Usage: svc-start <name> <port> <cwd> <command...>" >&2
        return 1
    fi

    # services.json is authoritative when present. Authorization uses
    # service_runners/initializer_agent, never broad repo collaborators.
    # The check intentionally precedes every process-management side effect.
    _svc_authorize "$name" "$port" || return 1

    # Validate the start command before clearing the allocated port.
    if ! echo "$cmd" | grep -qE '(\$port|\$MY_SERVICE_PORT|--port|-p[[:space:]])'; then
        echo "[svc] FAIL: command refuses to start — no explicit port argument" >&2
        echo "[svc]   command: $cmd" >&2
        echo "[svc]   service: $name (services.json port $port)" >&2
        echo "[svc]   required: add --port \$MY_SERVICE_PORT or -p \$MY_SERVICE_PORT" >&2
        return 1
    fi

    _svc_ensure_supervisord || return 1

    # Clear leftover processes on this port (rogue child processes
    # from previous runs that supervisord doesn't know about).
    if [ -n "$port" ] && [ "$port" != "-" ]; then
        fuser -k "${port}/tcp" 2>/dev/null
        sleep 0.3
    fi

    cat > "/tmp/supervisor/conf.d/${name}.conf" <<CONF
[program:${name}]
command=${cmd}
directory=${cwd}
autostart=false
autorestart=true
startretries=3
startsecs=3
stopasgroup=true
killasgroup=true
stdout_logfile=/tmp/supervisor/${name}-stdout.log
stderr_logfile=/tmp/supervisor/${name}-stderr.log
stdout_logfile_maxbytes=5MB
stdout_logfile_backups=2
stderr_logfile_maxbytes=5MB
stderr_logfile_backups=2
environment=PORT="${port}",MY_SERVICE_PORT="${port}"
CONF

    supervisorctl -c /tmp/supervisor/supervisord.conf reread \
        >/dev/null 2>&1
    supervisorctl -c /tmp/supervisor/supervisord.conf update \
        >/dev/null 2>&1
    supervisorctl -c /tmp/supervisor/supervisord.conf restart \
        "$name" 2>&1 | tail -3
}

svc-stop() {
    local name="${1:-}"
    if [ -z "$name" ]; then
        echo "Usage: svc-stop <name>" >&2
        return 1
    fi
    _svc_authorize "$name" "-" || return 1
    _svc_ensure_supervisord || return 1
    supervisorctl -c /tmp/supervisor/supervisord.conf stop "$name"
}

svc-restart() {
    local name="${1:-}"
    if [ -z "$name" ]; then
        echo "Usage: svc-restart <name>" >&2
        return 1
    fi
    _svc_authorize "$name" "-" || return 1
    _svc_ensure_supervisord || return 1
    supervisorctl -c /tmp/supervisor/supervisord.conf restart "$name"
}

svc-status() {
    _svc_ensure_supervisord || return 1
    if [ -n "$1" ]; then
        supervisorctl -c /tmp/supervisor/supervisord.conf status "$1"
    else
        supervisorctl -c /tmp/supervisor/supervisord.conf status
    fi
}

svc-logs() {
    _svc_ensure_supervisord || return 1
    local name="$1" stream="${2:-stderr}" n="${3:-50}"
    if [ -z "$name" ]; then
        echo "Usage: svc-logs <name> [stderr|stdout] [lines]" >&2
        return 1
    fi
    tail -n "$n" "/tmp/supervisor/${name}-${stream}.log" \
        2>/dev/null || echo "No ${stream} log for ${name}"
}

# ─── Legacy helpers (prefer svc-* for new code) ─────────────

stop-port() {
    local port=$1
    local pids=$(ss -tlnp "sport = :$port" 2>/dev/null \
        | grep -oP 'pid=\K[0-9]+' | sort -u)
    if [ -z "$pids" ]; then
        fuser -k "$port/tcp" 2>/dev/null && return 0
        return 0
    fi
    for p in $pids; do
        kill -9 "$p" 2>/dev/null && echo "Killed PID $p on port $port"
    done
    sleep 1
}

start-bg() {
    local logfile="/tmp/svc-$(basename $1).log"
    local pidfile="/tmp/svc-$(basename $1).pid"
    if [ -f "$pidfile" ]; then
        kill -9 "$(cat $pidfile)" 2>/dev/null
        rm -f "$pidfile"
        sleep 1
    fi
    stdbuf -oL -eL nohup "$@" > "$logfile" 2>&1 &
    local pid=$!
    echo "$pid" > "$pidfile"
    sleep 2
    if kill -0 $pid 2>/dev/null; then
        echo "Started PID $pid, log: $logfile"
    else
        echo "FAILED to start, check: $logfile"
        tail -20 "$logfile"
        rm -f "$pidfile"
    fi
}

# ─── /usr/local/bin/svc-* wrappers (non-interactive reach) ─────
# Claude Code's Bash tool runs as `bash -c`, which does NOT read
# .bashrc. Functions defined above are thus unreachable from the
# agent's tool calls — agents observed falling back to `nohup npm
# run dev` after `svc-start: command not found`, which bypasses
# supervisord tracking and triggers endless port-supervisor ESC
# loops.  Wrappers in /usr/local/bin source this file on each
# call and forward to the function.
#
# Callers:
#   - orchestrator start.sh (after bashrc append)
#   - agent_server._hooks.install_svc_wrappers (sidecar startup)
# Both are bundle-hot-update paths — image-pinned start.sh cannot
# do this because bash PID 1 doesn't re-read after bundle apply.
_install_svc_wrappers() {
    local src="${BASH_SOURCE[0]:-$0}"
    src=$(readlink -f "$src" 2>/dev/null || echo "$src")
    local _sudo=""
    if [ ! -w /usr/local/bin ]; then
        if command -v sudo >/dev/null 2>&1; then
            _sudo="sudo"
        else
            echo "[svc] /usr/local/bin not writable and sudo unavailable" >&2
            return 1
        fi
    fi
    for _fn in svc-start svc-stop svc-restart svc-status svc-logs; do
        local _target="/usr/local/bin/$_fn"
        local _body="#!/bin/bash
source \"$src\"
$_fn \"\$@\""
        if [ -f "$_target" ] && [ "$(cat "$_target" 2>/dev/null)" = "$_body" ]; then
            continue
        fi
        echo "$_body" | $_sudo tee "$_target" >/dev/null 2>&1 \
            && $_sudo chmod +x "$_target" 2>/dev/null \
            || { echo "[svc] install $_fn failed" >&2; return 1; }
    done
    echo "[svc] wrappers ready at /usr/local/bin/svc-* (source=$src)"
}

_upgrade_claude_code() {
    # v152 — bump bundled Claude Code CLI from the image-baked 2.1.81
    # to a pinned newer version that fixes problems we observed in
    # 335 rounds:
    #   - 2.1.101: hardcoded 5-min timeout aborting slow backends
    #              (qwen3.5-plus + extended thinking) regardless of
    #              API_TIMEOUT_MS
    #   - 2.1.108: DISABLE_TELEMETRY users falling back to 5-min
    #              prompt-cache TTL instead of 1h (we set
    #              CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 → token
    #              spend doubled)
    #   - 2.1.110: MCP tool calls hanging when SSE/HTTP server drops;
    #              non-streaming fallback multi-minute hangs
    #   - 2.1.113: subagents stalling mid-stream now fail with clear
    #              error after 10min instead of silent hang
    #   - 2.1.116: API 400 cache control TTL ordering with parallel
    #              requests
    #   - 2.1.121: memory leak when long-running tools fail to emit
    #              progress events
    # Image rebuild path takes ~30min and pins the version for weeks;
    # bashrc-extra path lets us upgrade in one bundle push (~30s) and
    # rollback by changing the version pin.
    local target_version="${CLAUDE_CODE_TARGET_VERSION:-2.1.122}"
    local current
    current=$(claude --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
    if [ "$current" = "$target_version" ]; then
        echo "[claude-code] already at $target_version — skip"
        return 0
    fi
    echo "[claude-code] upgrading $current → $target_version"
    # Use Tsinghua mirror (Dockerfile sets it for apt; npm needs explicit)
    local _sudo=""
    [ -w /usr/local/lib/node_modules ] || _sudo="sudo"
    $_sudo npm install -g \
        --registry=https://registry.npmmirror.com \
        "@anthropic-ai/claude-code@${target_version}" \
        2>&1 | tail -3
    local new_v
    new_v=$(claude --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
    if [ "$new_v" = "$target_version" ]; then
        echo "[claude-code] upgrade ok → $new_v"
        return 0
    fi
    echo "[claude-code] upgrade failed: still $new_v (target $target_version)" >&2
    return 1
}

_install_superpowers() {
    # Install superpowers plugin into the cache path Claude CLI auto-
    # discovers (~/.claude/plugins/cache/<marketplace>/<plugin>/<ver>).
    # Idempotent: skips if plugin.json already present at the target.
    local src="/opt/agent/skills/superpowers"
    local dst="/home/node/.claude/plugins/cache/claude-plugins-official/superpowers/5.0.7"
    if [ ! -d "$src" ]; then
        echo "[superpowers] source missing at $src — skip" >&2
        return 0
    fi
    if [ -f "$dst/.claude-plugin/plugin.json" ]; then
        echo "[superpowers] already installed at $dst — skip" >&2
        return 0
    fi
    sudo mkdir -p "$(dirname "$dst")" 2>/dev/null || mkdir -p "$(dirname "$dst")" 2>/dev/null
    if sudo cp -r "$src" "$dst" 2>/dev/null || cp -r "$src" "$dst" 2>/dev/null; then
        sudo chown -R node:node /home/node/.claude/plugins/ 2>/dev/null || true
        echo "[superpowers] plugin installed at $dst"
        return 0
    fi
    echo "[superpowers] install failed (cp returned non-zero)" >&2
    return 1
}

# CLI entry: `bash bashrc-extra.sh --ensure-supervisor` → prepare the
# supervisord runtime in image-pinned sidecars after hot bundle extraction.
# `bash bashrc-extra.sh --install-wrappers` → install svc-* wrappers only.
# `bash bashrc-extra.sh --prewarm-optional` → install superpowers and attempt
# the non-fatal Claude Code upgrade. Sourced usage (>> .bashrc or
# `source bashrc-extra.sh`) → just define functions, do nothing extra.
if [ "${BASH_SOURCE[0]:-}" = "${0:-}" ] && [ "${1:-}" = "--ensure-supervisor" ]; then
    _svc_ensure_supervisord
    exit $?
fi
if [ "${BASH_SOURCE[0]:-}" = "${0:-}" ] && [ "${1:-}" = "--install-wrappers" ]; then
    _install_svc_wrappers
    exit $?
fi
if [ "${BASH_SOURCE[0]:-}" = "${0:-}" ] && [ "${1:-}" = "--prewarm-optional" ]; then
    _install_superpowers
    sp_rc=$?
    # v152 — non-fatal claude-code upgrade. Failure here doesn't block
    # the round (image-baked 2.1.81 still works, just lacks the fixes).
    _upgrade_claude_code || true
    exit $sp_rc
fi
