import asyncio
from pathlib import Path
import sys
from unittest.mock import AsyncMock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from wecom_service import main
from wecom_service.services.link_service import LinkBatchResult


@pytest.mark.asyncio
async def test_sync_wecom_data_runs_all_steps_in_order(monkeypatch):
    call_order = []

    async def mock_sync_all_departments(force: bool = False):
        call_order.append(("departments", force))
        return {"success": True, "message": "departments ok"}

    async def mock_sync_department_links(department_result):
        call_order.append(("department_link", department_result["success"]))
        return {"success": True, "message": "department link ok"}

    async def mock_sync_all_users(force: bool = False):
        call_order.append(("users", force))
        return {"success": True, "message": "users ok"}

    async def mock_sync_user_links(user_result):
        call_order.append(("user_link", user_result["success"]))
        return {"success": True, "message": "user link ok"}

    async def mock_link_all_wecom_users(force: bool = False):
        call_order.append(("identity_link", force))
        result = LinkBatchResult()
        result.linked_count = 1
        return result

    monkeypatch.setattr(main, "sync_all_departments", mock_sync_all_departments)
    monkeypatch.setattr(main, "_sync_department_links", mock_sync_department_links)
    monkeypatch.setattr(main, "sync_all_users", mock_sync_all_users)
    monkeypatch.setattr(main, "_sync_user_links", mock_sync_user_links)
    monkeypatch.setattr(main, "link_all_wecom_users", mock_link_all_wecom_users)

    result = await main.sync_wecom_data()

    assert call_order == [
        ("departments", False),
        ("department_link", True),
        ("users", False),
        ("user_link", True),
        ("identity_link", False),
    ]
    assert result["success"] is True
    assert result["department_result"]["success"] is True
    assert result["department_link_result"]["success"] is True
    assert result["user_result"]["success"] is True
    assert result["user_link_result"]["success"] is True
    assert result["identity_link_result"]["success"] is True


@pytest.mark.asyncio
async def test_sync_wecom_data_continues_when_department_sync_fails(monkeypatch):
    call_order = []

    async def mock_sync_all_departments(force: bool = False):
        call_order.append("departments")
        return {"success": False, "message": "departments failed"}

    async def mock_sync_department_links(department_result):
        call_order.append("department_link")
        return {"success": False, "message": "department link skipped", "source_success": department_result["success"]}

    async def mock_sync_all_users(force: bool = False):
        call_order.append("users")
        return {"success": True, "message": "users ok"}

    async def mock_sync_user_links(user_result):
        call_order.append("user_link")
        return {"success": True, "message": "user link ok", "source_success": user_result["success"]}

    async def mock_link_all_wecom_users(force: bool = False):
        call_order.append("identity_link")
        return LinkBatchResult()

    monkeypatch.setattr(main, "sync_all_departments", mock_sync_all_departments)
    monkeypatch.setattr(main, "_sync_department_links", mock_sync_department_links)
    monkeypatch.setattr(main, "sync_all_users", mock_sync_all_users)
    monkeypatch.setattr(main, "_sync_user_links", mock_sync_user_links)
    monkeypatch.setattr(main, "link_all_wecom_users", mock_link_all_wecom_users)

    result = await main.sync_wecom_data()

    assert call_order == ["departments", "department_link", "users", "user_link", "identity_link"]
    assert result["success"] is False
    assert result["department_result"]["success"] is False
    assert result["user_result"]["success"] is True
    assert result["identity_link_result"]["success"] is True


@pytest.mark.asyncio
async def test_sync_wecom_data_captures_exceptions_and_continues(monkeypatch):
    call_order = []

    async def mock_sync_all_departments(force: bool = False):
        call_order.append("departments")
        raise RuntimeError("department crashed")

    async def mock_sync_department_links(department_result):
        call_order.append("department_link")
        return {"success": False, "message": "department link skipped", "source_success": department_result["success"]}

    async def mock_sync_all_users(force: bool = False):
        call_order.append("users")
        return {"success": True, "message": "users ok"}

    async def mock_sync_user_links(user_result):
        call_order.append("user_link")
        return {"success": True, "message": "user link ok", "source_success": user_result["success"]}

    async def mock_link_all_wecom_users(force: bool = False):
        call_order.append("identity_link")
        raise RuntimeError("identity link crashed")

    monkeypatch.setattr(main, "sync_all_departments", mock_sync_all_departments)
    monkeypatch.setattr(main, "_sync_department_links", mock_sync_department_links)
    monkeypatch.setattr(main, "sync_all_users", mock_sync_all_users)
    monkeypatch.setattr(main, "_sync_user_links", mock_sync_user_links)
    monkeypatch.setattr(main, "link_all_wecom_users", mock_link_all_wecom_users)

    result = await main.sync_wecom_data()

    assert call_order == ["departments", "department_link", "users", "user_link", "identity_link"]
    assert result["success"] is False
    assert result["department_result"]["success"] is False
    assert "department crashed" in result["department_result"]["message"]
    assert result["user_result"]["success"] is True
    assert result["identity_link_result"]["success"] is False
    assert "identity link crashed" in result["identity_link_result"]["message"]


def test_run_nightly_wecom_sync_wraps_async_function():
    original = main.sync_wecom_data
    try:
        main.sync_wecom_data = AsyncMock(return_value={"success": True, "message": "ok"})
        main._run_nightly_wecom_sync()
        main.sync_wecom_data.assert_awaited_once()
    finally:
        main.sync_wecom_data = original


def test_run_hourly_vacation_sync_wraps_async_function():
    original = main.sync_all_vacation_balances
    try:
        main.sync_all_vacation_balances = AsyncMock(
            return_value={"success": True, "message": "vacation ok"}
        )
        main._run_hourly_vacation_sync()
        main.sync_all_vacation_balances.assert_awaited_once()
    finally:
        main.sync_all_vacation_balances = original


@pytest.mark.asyncio
async def test_lifespan_registers_nightly_wecom_sync_job(monkeypatch):
    added_jobs = []

    def mock_add_job(func, trigger, **kwargs):
        added_jobs.append({"func": func, "trigger": trigger, **kwargs})

    monkeypatch.setattr(main.scheduler, "add_job", mock_add_job)
    monkeypatch.setattr(main.scheduler, "start", lambda: None)
    monkeypatch.setattr(main.scheduler, "shutdown", lambda: None)
    monkeypatch.setattr(main.SQLModel.metadata, "create_all", lambda engine: None)
    monkeypatch.setattr(main, "run_startup_migrations", lambda: None)
    monkeypatch.setattr(main.manager, "check_and_refresh_token", lambda: None)

    async with main.lifespan(main.app):
        pass

    vacation_startup_job = next(
        job for job in added_jobs if job.get("id") == "vacation_sync_startup"
    )
    vacation_hourly_job = next(
        job for job in added_jobs if job.get("id") == "vacation_sync_hourly"
    )
    nightly_base_sync_job = next(
        job for job in added_jobs if job.get("id") == "wecom_base_sync_nightly"
    )
    nightly_approval_job = next(
        job for job in added_jobs if job.get("id") == "approval_detail_sync_nightly"
    )

    assert vacation_startup_job["func"] is main._run_hourly_vacation_sync
    assert vacation_startup_job["trigger"] == "date"

    assert vacation_hourly_job["func"] is main._run_hourly_vacation_sync
    assert vacation_hourly_job["trigger"] == "interval"
    assert vacation_hourly_job["hours"] == 1

    assert nightly_base_sync_job["func"] is main._run_nightly_wecom_sync
    assert nightly_base_sync_job["trigger"] == "cron"
    assert nightly_base_sync_job["hour"] == 3
    assert nightly_base_sync_job["minute"] == 0

    assert nightly_approval_job["func"] is main._run_nightly_approval_backfill
    assert nightly_approval_job["trigger"] == "cron"
    assert nightly_approval_job["hour"] == 4
    assert nightly_approval_job["minute"] == 0
