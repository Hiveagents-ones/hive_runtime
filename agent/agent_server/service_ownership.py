#!/usr/bin/env python3
"""Shared service-runner authorization for deploy-side shell entrypoints."""

from __future__ import annotations

import json
import os
import re
import shlex
import subprocess
import sys
from typing import Any


BLOCKED = 2


class AuthorizationError(ValueError):
    """Raised when a service lifecycle action is not authorized."""


def _load_service_map(path: str) -> dict[str, dict[str, Any]]:
    try:
        with open(path, encoding="utf-8") as handle:
            payload = json.load(handle)
    except (OSError, json.JSONDecodeError, TypeError, ValueError) as exc:
        raise AuthorizationError(
            f"services.json is unreadable: {exc}"
        ) from exc

    services = payload.get("services") if isinstance(payload, dict) else None
    if not isinstance(services, dict):
        raise AuthorizationError("services.json has no valid services map")
    return services


def _service_runners(service: dict[str, Any]) -> list[str]:
    runners: list[str] = []
    configured = service.get("service_runners")
    if isinstance(configured, list):
        for value in configured:
            if isinstance(value, str) and value and value not in runners:
                runners.append(value)
    initializer = service.get("initializer_agent")
    if (
        isinstance(initializer, str)
        and initializer
        and initializer not in runners
    ):
        runners.append(initializer)
    return runners


def authorize_service(
    services_path: str,
    agent_id: str,
    service_name: str,
    supplied_port: str = "",
) -> dict[str, Any]:
    """Return the service when ``agent_id`` may manage it, else raise."""
    if not agent_id:
        raise AuthorizationError(
            "AGENT_ID is required while services.json exists"
        )
    if not service_name:
        raise AuthorizationError("service name is required")

    services = _load_service_map(services_path)
    service = services.get(service_name)
    if not isinstance(service, dict):
        raise AuthorizationError(
            f"service '{service_name}' is not declared in services.json"
        )

    runners = _service_runners(service)
    if not runners:
        raise AuthorizationError(
            f"service '{service_name}' has no service runner"
        )
    if agent_id not in runners:
        raise AuthorizationError(
            f"agent '{agent_id}' is not a service runner for "
            f"'{service_name}' (runners: {', '.join(runners)})"
        )

    if supplied_port and supplied_port != "-":
        expected_port = service.get("port")
        if expected_port in (None, "", 0):
            raise AuthorizationError(
                f"service '{service_name}' has no allocated port"
            )
        if str(expected_port) != str(supplied_port):
            raise AuthorizationError(
                f"port {supplied_port} does not match services.json "
                f"allocation {expected_port} for '{service_name}'"
            )
    return service


def authorize_port(
    services_path: str,
    agent_id: str,
    port: str,
) -> str:
    """Authorize management of a declared service selected by port."""
    services = _load_service_map(services_path)
    matches = [
        name
        for name, service in services.items()
        if isinstance(service, dict)
        and str(service.get("port", "")) == str(port)
    ]
    if len(matches) != 1:
        raise AuthorizationError(
            f"port {port} does not map to exactly one declared service"
        )
    authorize_service(services_path, agent_id, matches[0], str(port))
    return matches[0]


def environment_lines(services_path: str, agent_id: str) -> list[str]:
    """Build service port exports, assigning MY_SERVICE_PORT to runners only."""
    services = _load_service_map(services_path)
    lines: list[str] = []
    primary_port: Any = None
    for name, service in services.items():
        if not isinstance(service, dict):
            continue
        port = service.get("port")
        if port in (None, "", 0):
            continue
        env_name = re.sub(r"[^A-Z0-9_]", "_", str(name).upper())
        lines.append(f"{env_name}_PORT={port}")
        if (
            primary_port is None
            and agent_id
            and agent_id in _service_runners(service)
        ):
            primary_port = port
    if primary_port is not None:
        lines.append(f"MY_SERVICE_PORT={primary_port}")
    return lines


def _command_segments(command: str) -> list[list[str]]:
    lexer = shlex.shlex(
        command,
        posix=True,
        punctuation_chars=";&|()",
    )
    lexer.whitespace_split = True
    lexer.commenters = ""
    segments: list[list[str]] = []
    current: list[str] = []
    for token in lexer:
        if token and set(token) <= set(";&|()"):
            if current:
                segments.append(current)
                current = []
        else:
            current.append(token)
    if current:
        segments.append(current)
    return segments


def _direct_command(tokens: list[str]) -> list[str]:
    cursor = 0
    while cursor < len(tokens) and "=" in tokens[cursor]:
        name = tokens[cursor].split("=", 1)[0]
        if not name.replace("_", "a").isalnum():
            break
        cursor += 1
    while cursor < len(tokens):
        command = os.path.basename(tokens[cursor])
        if command in {"command", "exec"}:
            cursor += 1
            continue
        if command == "sudo":
            cursor += 1
            while cursor < len(tokens) and tokens[cursor].startswith("-"):
                option = tokens[cursor]
                cursor += 1
                if option in {
                    "-C", "-D", "-g", "-h", "-p", "-R", "-T", "-u",
                }:
                    cursor += 1
            continue
        break
    return tokens[cursor:]


def _listening_pid_ports() -> dict[str, set[str]]:
    try:
        result = subprocess.run(
            ["ss", "-ltnp"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return {}

    mapping: dict[str, set[str]] = {}
    for line in result.stdout.splitlines():
        fields = line.split()
        if len(fields) < 5 or fields[0] != "LISTEN":
            continue
        local_address = fields[3]
        if ":" not in local_address:
            continue
        port = local_address.rsplit(":", 1)[-1]
        if not port.isdigit():
            continue
        for match in re.finditer(r"pid=(\d+)", line):
            mapping.setdefault(match.group(1), set()).add(port)
    return mapping


def authorize_destructive_command(
    services_path: str,
    agent_id: str,
    command: str,
) -> None:
    """Authorize reliably parsed service lifecycle and port-kill commands."""
    pid_ports: dict[str, set[str]] | None = None
    for raw_segment in _command_segments(command):
        argv = _direct_command(raw_segment)
        if not argv:
            continue
        command_name = os.path.basename(argv[0])
        args = argv[1:]

        if command_name in {"svc-stop", "svc-restart"}:
            service_name = next(
                (arg for arg in args if arg and not arg.startswith("-")),
                "",
            )
            authorize_service(services_path, agent_id, service_name)
            continue

        if command_name == "fuser" and any(
            arg == "-k" or (arg.startswith("-") and "k" in arg[1:])
            for arg in args
        ):
            ports = []
            for arg in args:
                match = re.fullmatch(r"(\d+)(?:/tcp)?", arg)
                if match:
                    ports.append(match.group(1))
            if not ports:
                raise AuthorizationError(
                    "cannot resolve a declared service port from fuser -k"
                )
            for port in ports:
                authorize_port(services_path, agent_id, port)
            continue

        if command_name == "kill":
            if "-0" in args:
                continue
            pids = [arg for arg in args if arg.isdigit()]
            if not pids:
                continue
            if pid_ports is None:
                pid_ports = _listening_pid_ports()
            for pid in pids:
                for port in pid_ports.get(pid, set()):
                    authorize_port(services_path, agent_id, port)


def _main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(
            "usage: service_ownership.py "
            "check-service|guard-command|env ...",
            file=sys.stderr,
        )
        return BLOCKED

    action = argv[1]
    try:
        if action == "check-service" and len(argv) == 6:
            authorize_service(argv[2], argv[3], argv[4], argv[5])
            return 0
        if action == "guard-command" and len(argv) == 5:
            authorize_destructive_command(argv[2], argv[3], argv[4])
            return 0
        if action == "env" and len(argv) == 4:
            print("\n".join(environment_lines(argv[2], argv[3])))
            return 0
        raise AuthorizationError(f"invalid {action!r} arguments")
    except AuthorizationError as exc:
        print(f"[service-ownership] BLOCKED: {exc}", file=sys.stderr)
        return BLOCKED


if __name__ == "__main__":
    raise SystemExit(_main(sys.argv))
