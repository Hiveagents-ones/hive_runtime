# HiveCore Sandbox - Isolated code execution environment
FROM node:22-slim

ENV NODE_ENV=production
ENV WORKSPACE_DIR=/workspace
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    python3 \
    python3-pip \
    python3-venv \
    build-essential \
    git \
    awscli \
    netcat-openbsd \
    sudo \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/bin/python

# Install Caddy (static binary for reverse proxy)
RUN curl -L "https://github.com/caddyserver/caddy/releases/download/v2.8.4/caddy_2.8.4_linux_amd64.tar.gz" \
    | tar -xz -C /usr/local/bin caddy \
    && chmod +x /usr/local/bin/caddy

# Install Claude Code CLI globally (as root, accessible to node via sudo)
RUN npm install -g @anthropic-ai/claude-code

# Create workspace directory
RUN mkdir -p ${WORKSPACE_DIR} && \
    chown -R node:node ${WORKSPACE_DIR}

# Install common Python packages (including redis for Task Agent)
RUN pip3 install --no-cache-dir --break-system-packages \
    flask \
    fastapi \
    uvicorn \
    requests \
    httpx \
    pydantic \
    redis

# Create app directory
RUN mkdir -p /app && chown -R node:node /app

# Copy Task Agent and SiliconFlow proxy scripts
COPY task_agent.py /app/task_agent.py
COPY siliconflow_proxy.py /app/siliconflow_proxy.py
RUN chmod +x /app/task_agent.py /app/siliconflow_proxy.py

# Grant node user full sudo access (isolated sandbox container)
# Claude Code needs to install tools at runtime (e.g. playwright, python packages)
RUN echo "node ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/node-all && \
    chmod 440 /etc/sudoers.d/node-all

WORKDIR /app

# Create startup script with health server and Task Agent
RUN cat > /app/start.sh << 'STARTSCRIPT'
#!/bin/bash
set -e

echo "[Sandbox] Starting..."
echo "[Sandbox] PROJECT_ID: ${PROJECT_ID:-not set}"
echo "[Sandbox] REDIS_URL: ${REDIS_URL:-not set}"

# Start simple health check server in background
python3 -c "
from http.server import HTTPServer, BaseHTTPRequestHandler
import threading

class HealthHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/health':
            self.send_response(200)
            self.send_header('Content-type', 'text/plain')
            self.end_headers()
            self.wfile.write(b'OK')
        else:
            self.send_response(404)
            self.end_headers()
    def log_message(self, format, *args):
        pass  # Suppress logs

server = HTTPServer(('0.0.0.0', 8080), HealthHandler)
print('[Sandbox] Health server started on port 8080')
server.serve_forever()
" &

# ============ Self-init: set up workspace directories ============
# These steps used to be done remotely by the Worker via ECS Exec,
# blocking it for ~5-10s.  Running them locally at startup is faster
# and frees the Worker entirely.
echo "[Sandbox] Setting up workspace directories..."

# Need root for directory setup — use sudo since we run as node
sudo mkdir -p ${WORKSPACE_DIR}/delivery ${WORKSPACE_DIR}/working
sudo chown -R node:node ${WORKSPACE_DIR}/delivery ${WORKSPACE_DIR}/working

sudo mkdir -p ${WORKSPACE_DIR}/assets ${WORKSPACE_DIR}/.claude
sudo chown -R node:node ${WORKSPACE_DIR}/assets ${WORKSPACE_DIR}/.claude

# Lock down workspace root to prevent agent file leakage
sudo chown root:root ${WORKSPACE_DIR}
sudo chmod 755 ${WORKSPACE_DIR}

# Initialize git repo for multi-agent collaboration
cd ${WORKSPACE_DIR}/delivery
if [ ! -d ".git" ]; then
    git init
    git add -A 2>/dev/null || true
    git commit --allow-empty -m "Initial commit" 2>/dev/null || true
fi
cd /app

echo "[Sandbox] Workspace directories ready"

# Sync files from S3 if configured
if [ -n "$S3_BUCKET" ] && [ -n "$S3_PREFIX" ]; then
    echo "[Sandbox] Syncing from s3://${S3_BUCKET}/${S3_PREFIX}/files/"
    aws s3 sync "s3://${S3_BUCKET}/${S3_PREFIX}/files/" "${WORKSPACE_DIR}/" --quiet || true
    echo "[Sandbox] Sync complete"
fi

# Start Task Agent if REDIS_URL is configured (async execution mode)
if [ -n "$REDIS_URL" ] && [ -n "$PROJECT_ID" ]; then
    echo "[Sandbox] Starting Task Agent for async execution..."
    python3 /app/task_agent.py &
    TASK_AGENT_PID=$!
    echo "[Sandbox] Task Agent started with PID $TASK_AGENT_PID"
else
    echo "[Sandbox] Task Agent not started (REDIS_URL or PROJECT_ID not set)"
    echo "[Sandbox] Running in legacy execute-command mode"
fi

echo "[Sandbox] Ready for execution"

# Keep container running
exec tail -f /dev/null
STARTSCRIPT

RUN chmod +x /app/start.sh

WORKDIR ${WORKSPACE_DIR}

# Initialize git with global config (for container use)
RUN git config --global user.email "sandbox@hivecore.local" && \
    git config --global user.name "HiveCore Sandbox" && \
    git config --global init.defaultBranch main && \
    git init && \
    chown -R node:node ${WORKSPACE_DIR}

# Pre-create .claude directory for MCP config and settings
RUN mkdir -p /home/node/.claude && chown -R node:node /home/node/.claude

# Run as node user for security
USER node

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:8080/health || exit 1

# Start the sandbox
CMD ["/bin/bash", "/app/start.sh"]
