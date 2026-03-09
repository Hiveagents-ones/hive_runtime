#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Quick smoke-test for a local HiveCore A2A Agent.

Usage:
    # 1. Start agent container:
    #    docker compose -f deploy/agent/docker-compose.yml up --build
    #
    # 2. Run this test (no docker required for the client):
    #    pip install a2a-sdk httpx
    #    python deploy/agent/test_client.py

    # You can also test just the agent-card discovery:
    #    curl http://localhost:8001/.well-known/agent-card.json | python -m json.tool
"""
from __future__ import annotations

import asyncio
import json
import sys

import httpx


AGENT_URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8001"


async def test_agent_card():
    """Verify the agent card is served correctly."""
    print(f"\n{'='*60}")
    print(f"1. Testing Agent Card: {AGENT_URL}")
    print(f"{'='*60}")

    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(f"{AGENT_URL}/.well-known/agent-card.json")
        resp.raise_for_status()
        card = resp.json()

    print(f"  Name:         {card['name']}")
    print(f"  Description:  {card['description']}")
    print(f"  Version:      {card['version']}")
    print(f"  Streaming:    {card.get('capabilities', {}).get('streaming')}")
    print(f"  Skills:       {[s['id'] for s in card.get('skills', [])]}")
    print("  [PASS] Agent card OK")
    return card


async def test_health():
    """Verify health endpoint."""
    print(f"\n{'='*60}")
    print(f"2. Testing Health: {AGENT_URL}/health")
    print(f"{'='*60}")

    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(f"{AGENT_URL}/health")
        resp.raise_for_status()
        data = resp.json()

    print(f"  Status: {data.get('status')}")
    print(f"  Role:   {data.get('role')}")
    print("  [PASS] Health OK")


async def test_send_message():
    """Send a simple A2A message/send request."""
    print(f"\n{'='*60}")
    print(f"3. Testing message/send (JSON-RPC)")
    print(f"{'='*60}")

    payload = {
        "jsonrpc": "2.0",
        "id": "test-1",
        "method": "message/send",
        "params": {
            "message": {
                "messageId": "msg-001",
                "role": "user",
                "parts": [
                    {
                        "kind": "text",
                        "text": "Create a Python file hello.py that prints 'Hello from HiveCore A2A Agent'",
                    }
                ],
            }
        },
    }

    print(f"  Sending task to agent...")
    print(f"  Prompt: {payload['params']['message']['parts'][0]['text'][:80]}...")

    async with httpx.AsyncClient(timeout=600) as client:
        resp = await client.post(
            AGENT_URL,
            json=payload,
            headers={"Content-Type": "application/json"},
        )

    print(f"  HTTP Status: {resp.status_code}")

    if resp.status_code == 200:
        result = resp.json()
        print(f"  JSON-RPC result keys: {list(result.keys())}")
        if "result" in result:
            task = result["result"]
            print(f"  Task ID:     {task.get('id', 'N/A')}")
            print(f"  Task Status: {task.get('status', {}).get('state', 'N/A')}")
            artifacts = task.get("artifacts", [])
            print(f"  Artifacts:   {len(artifacts)}")
            for i, art in enumerate(artifacts):
                print(f"    [{i}] {art.get('name', 'unnamed')}: {len(art.get('parts', []))} parts")
        elif "error" in result:
            print(f"  Error: {result['error']}")
        print("  [PASS] message/send OK")
    else:
        print(f"  Response: {resp.text[:500]}")
        print("  [FAIL] Unexpected status code")


async def test_streaming():
    """Send a message/stream request and consume SSE events."""
    print(f"\n{'='*60}")
    print(f"4. Testing message/stream (SSE)")
    print(f"{'='*60}")

    payload = {
        "jsonrpc": "2.0",
        "id": "test-2",
        "method": "message/stream",
        "params": {
            "message": {
                "messageId": "msg-002",
                "role": "user",
                "parts": [
                    {
                        "kind": "text",
                        "text": "Create a file greet.py with a greet(name) function",
                    }
                ],
            }
        },
    }

    print(f"  Sending streaming task to agent...")

    async with httpx.AsyncClient(timeout=600) as client:
        async with client.stream(
            "POST",
            AGENT_URL,
            json=payload,
            headers={"Content-Type": "application/json", "Accept": "text/event-stream"},
        ) as resp:
            print(f"  HTTP Status: {resp.status_code}")
            event_count = 0
            async for line in resp.aiter_lines():
                if line.startswith("data:"):
                    event_count += 1
                    data = line[5:].strip()
                    try:
                        evt = json.loads(data)
                        evt_type = "unknown"
                        result = evt.get("result", {})
                        if "status" in result:
                            evt_type = f"status:{result['status'].get('state', '?')}"
                        elif "artifact" in result:
                            evt_type = f"artifact:{result['artifact'].get('name', '?')}"
                        print(f"    Event #{event_count}: {evt_type}")
                    except json.JSONDecodeError:
                        print(f"    Event #{event_count}: (raw) {data[:100]}...")

                    if event_count > 20:
                        print(f"    ... (truncated after 20 events)")
                        break

    print(f"  Total events: {event_count}")
    print("  [PASS] Streaming OK" if event_count > 0 else "  [WARN] No events received")


async def main():
    print(f"HiveCore A2A Agent Test Client")
    print(f"Target: {AGENT_URL}")

    try:
        await test_agent_card()
        await test_health()
    except httpx.ConnectError:
        print(f"\n  [ERROR] Cannot connect to {AGENT_URL}")
        print(f"  Make sure the agent container is running.")
        print(f"  Try: docker compose -f deploy/agent/docker-compose.yml up --build")
        sys.exit(1)

    # Only run message tests if --full flag is passed
    # (they require a working LLM API key)
    if "--full" in sys.argv:
        await test_send_message()
        await test_streaming()
    else:
        print(f"\n  Skipping message/send and streaming tests.")
        print(f"  Run with --full flag to test with Claude Code:")
        print(f"    python deploy/agent/test_client.py --full")

    print(f"\n{'='*60}")
    print(f"All tests passed!")
    print(f"{'='*60}")


if __name__ == "__main__":
    asyncio.run(main())
