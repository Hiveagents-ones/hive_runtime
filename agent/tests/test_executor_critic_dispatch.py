"""Sidecar critic dispatch unit tests.

Lightweight tests for ``_is_critic_query`` + ``_handle_critic_query``
that mock ``_run_claude_code`` to avoid spawning real claude CLI.
"""
from unittest.mock import MagicMock


def test_is_critic_query_true_with_marker():
    from agent_server.executor import _is_critic_query
    msg = MagicMock()
    msg.metadata = {"plan_critique_critic": "true"}
    assert _is_critic_query(msg) is True


def test_is_critic_query_false_without_marker():
    from agent_server.executor import _is_critic_query
    msg = MagicMock()
    msg.metadata = {"type": "peer_query"}
    assert _is_critic_query(msg) is False


def test_is_critic_query_false_when_message_none():
    from agent_server.executor import _is_critic_query
    assert _is_critic_query(None) is False


def test_is_critic_query_false_when_metadata_empty():
    from agent_server.executor import _is_critic_query
    msg = MagicMock()
    msg.metadata = None
    assert _is_critic_query(msg) is False
