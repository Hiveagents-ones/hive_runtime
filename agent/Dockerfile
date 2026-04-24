# HiveCore A2A Agent — runs as an independent A2A Server in ECS Fargate.
#
# Each container:
#   1. Exposes an A2A-compliant HTTP endpoint on port 8000
#   2. Runs Claude Code CLI locally for code generation
#   3. Manages its own /workspace without external orchestration
#
# Build:  docker build -t hivecore-agent -f deploy/agent/Dockerfile .
# Run:    docker run -p 8000:8000 -e AGENT_ROLE=backend hivecore-agent

FROM node:22-slim

# ── System labels ──────────────────────────────────────────────
LABEL maintainer="hivecore"
LABEL description="HiveCore A2A Agent Server"

# ── Environment defaults ───────────────────────────────────────
ENV NODE_ENV=production \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WORKSPACE_DIR=/workspace \
    A2A_PORT=8000 \
    AGENT_ROLE=developer \
    CLAUDE_CODE_MAX_TURNS=30

# ── Use Tsinghua mirror for faster downloads ─────────────────
RUN sed -i 's|deb.debian.org|mirrors.tuna.tsinghua.edu.cn|g' /etc/apt/sources.list.d/debian.sources 2>/dev/null || \
    sed -i 's|deb.debian.org|mirrors.tuna.tsinghua.edu.cn|g' /etc/apt/sources.list 2>/dev/null || true

# ── System packages ────────────────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
        curl \
        python3 \
        python3-pip \
        git \
        sudo \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/bin/python

# ── Claude Code CLI ────────────────────────────────────────────
RUN npm install -g @anthropic-ai/claude-code

# ── Python: A2A SDK + server deps ──────────────────────────────
COPY deploy/agent/requirements.txt /tmp/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages \
        -i https://pypi.tuna.tsinghua.edu.cn/simple \
        -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

# ── Agent server code ──────────────────────────────────────────
COPY deploy/agent/agent_server /opt/agent/agent_server

# ── peer-comm push: hooks / skills / commands are distributed
# via the CODE_BUNDLE_URL tar (see push_code.sh + start.sh hot-update
# path), NOT via Dockerfile COPY. Keeps the Dockerfile clean and lets
# hook/skill/command changes reach sidecars at the next fire without
# rebuilding the image. See memory/feedback_dockerfile_extra.md.

# ── Workspace setup ────────────────────────────────────────────
RUN mkdir -p ${WORKSPACE_DIR} /home/node/.claude \
    && chown -R node:node ${WORKSPACE_DIR} /home/node/.claude

# ── Git config (for multi-agent merge) ─────────────────────────
RUN git config --global user.email "agent@hivecore.local" \
    && git config --global user.name "HiveCore Agent" \
    && git config --global init.defaultBranch main

# ── Grant node user sudo (sandbox container, agents need tool install) ──
RUN echo "node ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/node-all \
    && chmod 440 /etc/sudoers.d/node-all

# ── Start script ───────────────────────────────────────────────
# Initialises workspace, then launches A2A server.
COPY deploy/agent/start.sh /opt/agent/start.sh
RUN chmod +x /opt/agent/start.sh

WORKDIR ${WORKSPACE_DIR}
USER node
EXPOSE ${A2A_PORT}

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -f http://localhost:${A2A_PORT}/health || exit 1

CMD ["/bin/bash", "/opt/agent/start.sh"]
