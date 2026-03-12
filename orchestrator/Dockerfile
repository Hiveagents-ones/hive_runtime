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
ENV NODE_ENV=production \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WORKSPACE_DIR=/workspace \
    CLAUDE_CODE_MAX_TURNS=30

# ── Conditionally use Tsinghua mirror for apt ─────────────
RUN if [ "$USE_CHINA_MIRROR" = "true" ]; then \
        sed -i 's|deb.debian.org|mirrors.tuna.tsinghua.edu.cn|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || \
        sed -i 's|deb.debian.org|mirrors.tuna.tsinghua.edu.cn|g' /etc/apt/sources.list 2>/dev/null || true; \
    fi

# ── System packages ───────────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
        curl \
        python3 \
        python3-pip \
        git \
        sudo \
        rsync \
        # Puppeteer / Chromium dependencies (for acceptance validation)
        libgbm1 \
        libasound2 \
        libatk-bridge2.0-0 \
        libatk1.0-0 \
        libcups2 \
        libdbus-1-3 \
        libdrm2 \
        libgtk-3-0 \
        libnspr4 \
        libnss3 \
        libx11-xcb1 \
        libxcomposite1 \
        libxdamage1 \
        libxrandr2 \
        fonts-noto-cjk \
        fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/bin/python

# ── Claude Code CLI ───────────────────────────────────────
RUN npm install -g @anthropic-ai/claude-code

# ── Puppeteer (pre-installed for acceptance validation) ───
# Pre-install Puppeteer + Chromium so the acceptance phase
# doesn't need to download ~300MB at runtime.
RUN npm install -g puppeteer \
    && npx puppeteer browsers install chromium 2>/dev/null || true

# ── Python dependencies ──────────────────────────────────
COPY deploy/orchestrator/requirements.txt /tmp/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages \
        $(if [ "$USE_CHINA_MIRROR" = "true" ]; then echo "-i https://pypi.tuna.tsinghua.edu.cn/simple"; fi) \
        -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

# ── Agent server code (reused by spawned agent processes) ─
COPY deploy/agent/agent_server /opt/agent/agent_server

# ── Peer-comm MCP server (A2A inter-agent communication) ──
COPY deploy/agent/peer_comm /opt/agent/peer_comm

# ── MCP Manager MCP server (dynamic MCP discovery/install) ─
COPY deploy/agent/mcp_manager /opt/agent/mcp_manager

# ── HiveCore core packages (AA analysis, TaskGraph, TaskBoard) ─
#    These are pure Python — no Django dependency.
COPY backend/src/hivecore_core /opt/packages/hivecore_core
COPY backend/src/agentscope /opt/packages/agentscope

# ── Orchestrator modules ─────────────────────────────────
COPY backend/orchestration/workspace_manager.py      /opt/orchestrator/orchestration/workspace_manager.py
COPY backend/orchestration/process_launcher.py       /opt/orchestrator/orchestration/process_launcher.py
COPY backend/orchestration/container_orchestrator.py /opt/orchestrator/orchestration/container_orchestrator.py
COPY backend/orchestration/api_client.py             /opt/orchestrator/orchestration/api_client.py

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

# ── Start script ─────────────────────────────────────────
COPY deploy/orchestrator/start.sh /opt/orchestrator/start.sh
RUN chmod +x /opt/orchestrator/start.sh

# ── PYTHONPATH: orchestrator + agent + core packages ─────
ENV PYTHONPATH="/opt/orchestrator:/opt/agent:/opt/packages"

WORKDIR ${WORKSPACE_DIR}
USER node

# No EXPOSE — this container doesn't serve external traffic.
# No HEALTHCHECK — it's a run-to-completion task, not a service.

CMD ["/bin/bash", "/opt/orchestrator/start.sh"]
