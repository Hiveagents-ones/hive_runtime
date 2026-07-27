"""Runtime user-gate recovery must reuse persisted request identity."""
from __future__ import annotations

import hashlib

import pytest


class _Response:
    def __init__(self, body):
        self._body = body

    def raise_for_status(self):
        return None

    def json(self):
        return self._body


class _Client:
    def __init__(self, board):
        self.board = board
        self.patches = []

    async def get(self, _url):
        return _Response(self.board)

    async def patch(self, url, json):
        self.patches.append((url, json))
        return _Response({})


@pytest.mark.asyncio
async def test_runtime_gate_reuses_consumed_reply_without_creating_new_request(
    monkeypatch,
):
    from user_gate.server import _resolve_confirmation

    question = "允许继续执行吗？"
    request_id = "runtime-request-1"
    round_id = "round-runtime-1"
    monkeypatch.setenv("EXECUTION_ROUND_ID", round_id)
    client = _Client({
        "current_task_id": "task-1",
        "tasks": [{
            "task_id": "task-1",
            "status": "pending",
            "metadata": {
                "user_gate_question": question,
                "user_gate_request_id": request_id,
                "user_gate_question_digest": hashlib.sha256(
                    question.encode("utf-8")
                ).hexdigest(),
                "execution_round_id": round_id,
                "user_gate_reply": "yes",
            },
        }],
    })

    answer = await _resolve_confirmation(
        question, client=client, base_url="http://agent", agent_id="a1",
        timeout_seconds=0,
    )

    assert answer == "yes"
    assert client.patches == []
