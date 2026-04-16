# HiveCore Orchestrator Container — single container that runs the full
# multi-agent execution pipeline internally.
#
# Inside this container:
#   1. container_orchestrator.py initialises a git repo
#   2. Optionally fetches project data from Django API and runs AA analysis
#   3. Spawns N agent_server processes (one per role, different ports)
#   4. Communicates with agents via A2A over localhost
#   5. Scaffold runs on main branch, others on git worktrees
#   6. Merges all branches, runs acceptance, uploads to S3
#
# Build:  docker build -t hivecore-orchestrator -f deploy/orchestrator/Dockerfile .
# Run:    docker run -e ORCHESTRATOR_CONFIG_B64=... hivecore-orchestrator

FROM node:22-slim

LABEL maintainer="hivecore"
LABEL description="HiveCore Orchestrator — single-container multi-agent execution"

# ── Build-time mirror toggle (local builds only) ──────────
ARG USE_CHINA_MIRROR=false

# ── Environment defaults ───────────────────────────────────
ENV NODE_ENV=development \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WORKSPACE_DIR=/workspace \
    CLAUDE_CODE_MAX_TURNS=30

# ── China mirrors (always — builds happen on Aliyun ECS) ───
RUN sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || \
    sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list 2>/dev/null || true \
    && npm config set registry https://registry.npmmirror.com

# ── System packages ───────────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
        curl \
        python3 \
        python3-pip \
        git \
        sudo \
        rsync \
        socat \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/bin/python

# ── Caddy (reverse proxy for preview) ────────────────────
RUN curl -fsSL https://caddyserver.com/api/download?os=linux\&arch=amd64 -o /usr/local/bin/caddy \
    && chmod +x /usr/local/bin/caddy \
    || echo "Caddy download failed (non-fatal)"

# ── Puppeteer config (use system chromium, skip download) ──
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

# ── Claude Code CLI ───────────────────────────────────────
RUN npm install -g @anthropic-ai/claude-code

# ── TypeScript language server (for LSP plugin) ──────────
RUN npm install -g typescript typescript-language-server

# ── Port management (safe service restart) ───────────────
RUN npm install -g port-whisperer

# ── Playwright + Chromium (acceptance browser testing) ────
# Pre-installed to avoid 10+ min download in China VPC at runtime.
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright-browsers
# Step 1: Playwright npm packages (core + test runner + MCP server)
RUN npm install -g playwright @playwright/test @playwright/mcp \
    && mkdir -p /opt/playwright-browsers
# Step 2: Chromium binary + ALL system deps (via playwright install-deps)
# PLAYWRIGHT_DOWNLOAD_HOST is set above so chromium downloads from China CDN.
RUN sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || \
        sed -i 's|deb.debian.org|mirrors.aliyun.com|g' /etc/apt/sources.list 2>/dev/null || true \
    && npx playwright install --with-deps chromium \
    && chmod -R 755 /opt/playwright-browsers \
    && rm -rf /var/lib/apt/lists/*

# ── Python dependencies ──────────────────────────────────
COPY deploy/orchestrator/requirements.txt /tmp/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages \
        $(if [ "$USE_CHINA_MIRROR" = "true" ]; then echo "-i https://mirrors.aliyun.com/pypi/simple"; fi) \
        -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

# ── Agent server code (reused by spawned agent processes) ─
COPY deploy/agent/claude_runner.py /opt/agent/claude_runner.py
COPY deploy/agent/a2a_serve.py     /opt/agent/a2a_serve.py
COPY deploy/agent/agent_server /opt/agent/agent_server

# ── Peer-comm MCP server (A2A inter-agent communication) ──
COPY deploy/agent/peer_comm /opt/agent/peer_comm

# ── MCP Manager MCP server (dynamic MCP discovery/install) ─
COPY deploy/agent/mcp_manager /opt/agent/mcp_manager

# ── Reflection MCP server (self-awareness + shared memory) ─
COPY deploy/agent/reflection /opt/agent/reflection

# ── HiveCore core packages (AA analysis, TaskGraph, TaskBoard) ─
#    These are pure Python — no Django dependency.
COPY backend/src/hivecore_core /opt/packages/hivecore_core
COPY backend/src/agentscope /opt/packages/agentscope

# ── Orchestrator modules ─────────────────────────────────
COPY backend/orchestration/workspace_manager.py      /opt/orchestrator/orchestration/workspace_manager.py
COPY backend/orchestration/process_launcher.py       /opt/orchestrator/orchestration/process_launcher.py
COPY backend/orchestration/container_orchestrator.py /opt/orchestrator/orchestration/container_orchestrator.py
COPY backend/orchestration/_acceptance.py            /opt/orchestrator/orchestration/_acceptance.py
COPY backend/orchestration/api_client.py             /opt/orchestrator/orchestration/api_client.py
COPY backend/orchestration/multi_container.py        /opt/orchestrator/orchestration/multi_container.py
COPY backend/orchestration/eci_launcher.py           /opt/orchestrator/orchestration/eci_launcher.py
COPY backend/orchestration/search_providers          /opt/orchestrator/orchestration/search_providers

# Create __init__.py so Python can import the package
RUN echo "" > /opt/orchestrator/orchestration/__init__.py

# ── Workspace setup ──────────────────────────────────────
RUN mkdir -p ${WORKSPACE_DIR}/repo /home/node/.claude \
    && chown -R node:node ${WORKSPACE_DIR} /home/node/.claude

# ── Git config ───────────────────────────────────────────
RUN git config --global user.email "agent@hivecore.local" \
    && git config --global user.name "HiveCore Agent" \
    && git config --global init.defaultBranch main

# ── Grant node user sudo ─────────────────────────────────
RUN echo "node ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/node-all \
    && chmod 440 /etc/sudoers.d/node-all

# ── Agent config (CLAUDE.md, hooks, bashrc — hot-updatable) ─
COPY deploy/orchestrator/agent-config /opt/orchestrator/agent-config

# ── Start scripts ────────────────────────────────────────
COPY deploy/orchestrator/start.sh /opt/orchestrator/start.sh
COPY deploy/agent/start.sh        /opt/agent/start.sh
RUN chmod +x /opt/orchestrator/start.sh /opt/agent/start.sh

# ── PYTHONPATH: orchestrator + agent + core packages ─────
ENV PYTHONPATH="/opt/orchestrator:/opt/agent:/opt/packages"

# ── NODE_PATH: allow require() of globally installed npm packages ──
# ── China VPC mirrors: npm registry + binary download CDNs ──
ENV NODE_PATH="/usr/local/lib/node_modules" \
    NPM_CONFIG_REGISTRY="https://registry.npmmirror.com" \
    PLAYWRIGHT_DOWNLOAD_HOST="https://cdn.npmmirror.com/binaries/playwright" \
    PUPPETEER_DOWNLOAD_BASE_URL="https://cdn.npmmirror.com/binaries/chrome-for-testing" \
    ELECTRON_MIRROR="https://cdn.npmmirror.com/binaries/electron/" \
    SASS_BINARY_SITE="https://cdn.npmmirror.com/binaries/node-sass" \
    PIP_INDEX_URL="https://mirrors.aliyun.com/pypi/simple"

WORKDIR ${WORKSPACE_DIR}
USER node

# ── Claude Code plugins (as node user) ────────────────────
RUN claude plugin marketplace add anthropics/claude-plugins-official \
    && claude plugin install frontend-design@claude-plugins-official \
    && claude plugin install typescript-lsp@claude-plugins-official \
    && claude plugin install playground@claude-plugins-official

# No EXPOSE — this container doesn't serve external traffic.
# No HEALTHCHECK — it's a run-to-completion task, not a service.

CMD ["/bin/bash", "/opt/orchestrator/start.sh"]
