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

_svc_ensure_supervisord() {
    if [ -f /tmp/.supervisord-ready ]; then
        return 0
    fi
    if ! command -v supervisord >/dev/null 2>&1; then
        echo "[svc] installing supervisor via pip..." >&2
        pip install --quiet supervisor \
            -i https://mirrors.aliyun.com/pypi/simple/ \
            >/dev/null 2>&1 || {
            echo "[svc] pip install supervisor failed" >&2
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
    if ! supervisorctl -c /tmp/supervisor/supervisord.conf status \
            >/dev/null 2>&1; then
        supervisord -c /tmp/supervisor/supervisord.conf
        sleep 1
    fi
    touch /tmp/.supervisord-ready
    return 0
}

# svc-start <name> <port> <cwd> <command...>
#   Register + start a service under supervisord.  Auto-restarts on
#   crash.  Idempotent — re-calling updates config + restarts.
# Example:
#   svc-start backend 8000 /workspace/backend npm run start
svc-start() {
    _svc_ensure_supervisord || return 1
    local name="$1" port="$2" cwd="$3"
    shift 3
    local cmd="$*"
    if [ -z "$name" ] || [ -z "$cwd" ] || [ -z "$cmd" ]; then
        echo "Usage: svc-start <name> <port> <cwd> <command...>" >&2
        return 1
    fi

    # Clear leftover processes on this port (rogue child processes
    # from previous runs that supervisord doesn't know about).
    if [ -n "$port" ] && [ "$port" != "-" ]; then
        fuser -k "${port}/tcp" 2>/dev/null
        sleep 0.3
    fi

    # v105 T1 (was v102 P3.10): REJECT commands without explicit
    # port reference.  agents must pass --port / -p / $MY_SERVICE_PORT
    # or $port explicitly.  WARN was insufficient — Supervisor
    # observed agents ignore warnings (v97 R4 / v98 R5 / v101 R3
    # all had Supervisor reporting port drift and agent not reacting).
    if ! echo "$cmd" | grep -qE '(\$port|\$MY_SERVICE_PORT|--port|-p[[:space:]])'; then
        echo "[svc] FAIL: command refuses to start — no explicit port argument" >&2
        echo "[svc]   command: $cmd" >&2
        echo "[svc]   service: $name (services.json port $port)" >&2
        echo "[svc]   required: add --port \$MY_SERVICE_PORT or -p \$MY_SERVICE_PORT" >&2
        echo "[svc]   framework defaults (3000/5173/8080) drift from consensus and cause port-drift failures" >&2
        return 1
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
    _svc_ensure_supervisord || return 1
    supervisorctl -c /tmp/supervisor/supervisord.conf stop "$1"
}

svc-restart() {
    _svc_ensure_supervisord || return 1
    supervisorctl -c /tmp/supervisor/supervisord.conf restart "$1"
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
