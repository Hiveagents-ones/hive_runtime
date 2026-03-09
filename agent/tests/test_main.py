# -*- coding: utf-8 -*-
"""Unit tests for agent_server.main — AgentCard, config, manifest."""
from __future__ import annotations

import json
import os
import tempfile
import pytest

os.environ.setdefault("AGENT_ROLE", "test-agent")
os.environ.setdefault("WORKSPACE_DIR", "/tmp/test-workspace")

from agent_server.main import (
    _get_config,
    _load_manifest,
    _parse_skills,
    build_agent_card,
)


# ---------------------------------------------------------------------------
# Skill parsing
# ---------------------------------------------------------------------------


class TestParseSkills:
    def test_json_string(self):
        skills = _parse_skills('[{"id": "api", "name": "API"}]', "dev")
        assert len(skills) == 1
        assert skills[0].id == "api"
        assert skills[0].name == "API"

    def test_list_of_dicts(self):
        skills = _parse_skills(
            [{"id": "ui", "name": "UI", "tags": ["react"]}], "dev"
        )
        assert len(skills) == 1
        assert skills[0].id == "ui"
        assert "react" in skills[0].tags

    def test_empty_string_falls_back(self):
        skills = _parse_skills("", "backend")
        assert len(skills) == 1
        assert skills[0].id == "backend"

    def test_invalid_json_falls_back(self):
        skills = _parse_skills("not-json", "backend")
        assert len(skills) == 1
        assert skills[0].id == "backend"

    def test_empty_list_falls_back(self):
        skills = _parse_skills([], "frontend")
        assert len(skills) == 1
        assert skills[0].id == "frontend"


# ---------------------------------------------------------------------------
# Agent manifest
# ---------------------------------------------------------------------------


class TestLoadManifest:
    def test_no_env_returns_empty(self):
        with _temp_env(AGENT_MANIFEST_PATH=""):
            assert _load_manifest() == {}

    def test_nonexistent_file_returns_empty(self):
        with _temp_env(AGENT_MANIFEST_PATH="/tmp/nonexistent_manifest_xyz.json"):
            assert _load_manifest() == {}

    def test_valid_manifest(self):
        manifest = {
            "role": "backend",
            "description": "Backend dev",
            "skills": [{"id": "api", "name": "API"}],
            "model": "claude-sonnet-4-20250514",
        }
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".json", delete=False
        ) as f:
            json.dump(manifest, f)
            f.flush()
            path = f.name

        try:
            with _temp_env(AGENT_MANIFEST_PATH=path):
                result = _load_manifest()
                assert result["role"] == "backend"
                assert result["model"] == "claude-sonnet-4-20250514"
                assert len(result["skills"]) == 1
        finally:
            os.unlink(path)

    def test_invalid_json_returns_empty(self):
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".json", delete=False
        ) as f:
            f.write("not valid json {{{")
            f.flush()
            path = f.name

        try:
            with _temp_env(AGENT_MANIFEST_PATH=path):
                assert _load_manifest() == {}
        finally:
            os.unlink(path)


# ---------------------------------------------------------------------------
# Config merging
# ---------------------------------------------------------------------------


class TestGetConfig:
    def test_env_vars(self):
        with _temp_env(
            AGENT_ROLE="frontend",
            AGENT_DESCRIPTION="Frontend dev",
            AGENT_MANIFEST_PATH="",
        ):
            config = _get_config()
            assert config["role"] == "frontend"
            assert config["description"] == "Frontend dev"

    def test_manifest_overrides_env(self):
        manifest = {"role": "custom-role", "description": "Custom agent"}
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".json", delete=False
        ) as f:
            json.dump(manifest, f)
            f.flush()
            path = f.name

        try:
            with _temp_env(
                AGENT_ROLE="env-role",
                AGENT_DESCRIPTION="env desc",
                AGENT_MANIFEST_PATH=path,
            ):
                config = _get_config()
                assert config["role"] == "custom-role"
                assert config["description"] == "Custom agent"
        finally:
            os.unlink(path)


# ---------------------------------------------------------------------------
# AgentCard
# ---------------------------------------------------------------------------


class TestBuildAgentCard:
    def test_basic_card(self):
        config = {
            "role": "backend",
            "description": "Backend engineer",
            "skills_json": '[{"id": "api", "name": "API Dev"}]',
            "model": "",
            "max_turns": 30,
            "port": 8000,
        }
        card = build_agent_card(config)
        assert card.name == "HiveCore-backend"
        assert card.description == "Backend engineer"
        assert card.capabilities.streaming is True
        assert len(card.skills) == 1
        assert card.skills[0].id == "api"

    def test_default_description(self):
        config = {
            "role": "qa",
            "description": "",
            "skills_json": "[]",
            "model": "",
            "max_turns": 30,
            "port": 8000,
        }
        card = build_agent_card(config)
        assert "qa" in card.description


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

import contextlib


@contextlib.contextmanager
def _temp_env(**env_vars):
    """Temporarily set environment variables."""
    old_values = {}
    for key, value in env_vars.items():
        old_values[key] = os.environ.get(key)
        if value is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = value
    try:
        yield
    finally:
        for key, old_value in old_values.items():
            if old_value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = old_value
