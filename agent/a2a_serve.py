#!/usr/bin/env python3
"""A2A Server launcher — process-name isolation.

Starts uvicorn programmatically so the process cmdline is
``python3 /opt/agent/a2a_serve.py`` instead of
``python3 -m uvicorn agent_server.main:app ...``.

This prevents agent code from accidentally killing the A2A
server via ``killall uvicorn`` or ``pkill -f uvicorn``.
"""
import os
import uvicorn

if __name__ == "__main__":
    port = int(os.environ.get("A2A_PORT", "48001"))
    uvicorn.run(
        "agent_server.main:app",
        host="0.0.0.0",
        port=port,
        log_level="info",
        app_dir="/opt/agent",
    )
