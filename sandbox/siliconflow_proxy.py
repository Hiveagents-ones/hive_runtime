#!/usr/bin/env python3
"""Proxy to inject 'thinking' parameter for SiliconFlow Anthropic-compatible API.

SiliconFlow requires the 'thinking' parameter to be explicitly set to
'enabled' or 'disabled'. Claude Code CLI sends 'adaptive' which is not
supported. This proxy intercepts requests and overrides thinking to 'disabled'.

Started automatically by task_agent.py when ANTHROPIC_BASE_URL points to
SiliconFlow. Listens on localhost:8901.
"""
import http.client
import json
import logging
import os
import ssl
import sys
import threading
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse

logging.basicConfig(
    level=logging.INFO,
    format="[SFProxy] %(asctime)s - %(levelname)s - %(message)s",
    stream=sys.stdout,
)
log = logging.getLogger(__name__)

UPSTREAM_HOST = os.environ.get("SF_PROXY_UPSTREAM", "api.siliconflow.cn")
LISTEN_PORT = int(os.environ.get("SF_PROXY_PORT", "8901"))

_ssl_ctx = ssl.create_default_context()


class ProxyHandler(BaseHTTPRequestHandler):

    def do_POST(self):
        content_len = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_len)

        try:
            data = json.loads(body)
            thinking = data.get("thinking", {})
            if not isinstance(thinking, dict) or thinking.get("type") not in ("enabled", "disabled"):
                data["thinking"] = {"type": "disabled"}
                log.info("Override thinking=%s -> disabled (model=%s)", thinking, data.get("model"))
            body = json.dumps(data).encode()
        except (json.JSONDecodeError, TypeError):
            pass

        headers = {}
        for key, val in self.headers.items():
            if key.lower() not in ("host", "content-length"):
                headers[key] = val
        headers["Content-Length"] = str(len(body))
        headers["Host"] = UPSTREAM_HOST

        # Debug: log auth header (masked)
        api_key = headers.get("x-api-key", headers.get("X-Api-Key", ""))
        auth_hdr = headers.get("authorization", headers.get("Authorization", ""))
        log.info("Auth: x-api-key=%s..., authorization=%s...",
                 api_key[:10] if api_key else "NONE",
                 auth_hdr[:15] if auth_hdr else "NONE")

        try:
            conn = http.client.HTTPSConnection(UPSTREAM_HOST, context=_ssl_ctx, timeout=600)
            conn.request("POST", self.path, body=body, headers=headers)
            resp = conn.getresponse()

            self.send_response(resp.status)
            for key, val in resp.getheaders():
                if key.lower() in ("transfer-encoding", "connection", "keep-alive"):
                    continue
                self.send_header(key, val)
            self.end_headers()

            while True:
                chunk = resp.read(1024)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
            conn.close()

        except Exception as e:
            log.error("Upstream error: %s", e)
            try:
                self.send_response(502)
                self.end_headers()
                self.wfile.write(f"Proxy error: {e}".encode())
            except Exception:
                pass

    def do_GET(self):
        if self.path == "/health":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"OK")
            return

        headers = {}
        for key, val in self.headers.items():
            if key.lower() not in ("host", "content-length"):
                headers[key] = val
        headers["Host"] = UPSTREAM_HOST

        try:
            conn = http.client.HTTPSConnection(UPSTREAM_HOST, context=_ssl_ctx, timeout=30)
            conn.request("GET", self.path, headers=headers)
            resp = conn.getresponse()
            body = resp.read()
            self.send_response(resp.status)
            for key, val in resp.getheaders():
                if key.lower() in ("transfer-encoding", "connection", "keep-alive"):
                    continue
                self.send_header(key, val)
            self.end_headers()
            self.wfile.write(body)
            conn.close()
        except Exception as e:
            log.error("GET error: %s", e)
            self.send_response(502)
            self.end_headers()

    def log_message(self, format, *args):
        pass


class ThreadedHTTPServer(HTTPServer):
    """Handle requests in separate threads for concurrent streaming."""
    def process_request(self, request, client_address):
        t = threading.Thread(target=self._handle, args=(request, client_address))
        t.daemon = True
        t.start()

    def _handle(self, request, client_address):
        try:
            self.finish_request(request, client_address)
        except Exception:
            self.handle_error(request, client_address)
        finally:
            self.shutdown_request(request)


def main():
    server = ThreadedHTTPServer(("0.0.0.0", LISTEN_PORT), ProxyHandler)
    log.info("Started on port %d -> https://%s", LISTEN_PORT, UPSTREAM_HOST)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.shutdown()


if __name__ == "__main__":
    main()
